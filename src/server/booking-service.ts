import type { BookingChannel, Prisma } from "@prisma/client";

import { BLOCKING_STATUSES, canTransition } from "@/domain/appointment-status";
import { DomainError } from "@/domain/errors";
import { normalizePhone } from "@/domain/phone";
import { type PricedService, quote } from "@/domain/pricing";
import { type LocalDate, fromLocal, hhmmToMinutes } from "@/domain/time";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { generateBookingCode, generateManageToken } from "@/lib/tokens";
import { findAvailableSlots } from "./availability-service";
import { enqueueMessage } from "./messaging";
import { recordAudit } from "./audit";

/**
 * Criação de agendamento **sem cadastro prévio**.
 *
 * O cliente informa nome e WhatsApp apenas neste passo. O registro em
 * `clients` é criado ou reaproveitado por telefone dentro da mesma transação,
 * então o histórico se acumula sozinho sem o cliente jamais criar uma senha.
 */

export type CreateBookingInput = {
  organizationId: string;
  locationId: string;
  serviceIds: string[];
  /** Nulo = "qualquer profissional": o sistema escolhe quem está livre. */
  barberId?: string | null;
  date: LocalDate;
  /** "18:30" */
  time: string;
  client: {
    name: string;
    phone: string;
    email?: string | null;
    document?: string | null;
    note?: string | null;
    marketingOptIn: boolean;
  };
  channel?: BookingChannel;
  ip?: string | null;
};

export type CreateBookingResult = {
  appointmentId: string;
  code: string;
  manageToken: string;
  manageUrl: string;
};

export async function createBooking(input: CreateBookingInput): Promise<CreateBookingResult> {
  const config = env();
  const phone = normalizePhone(input.client.phone);

  const org = await prisma.organization.findUnique({
    where: { id: input.organizationId },
    select: {
      id: true,
      slug: true,
      timezone: true,
      requireDeposit: true,
      depositPercent: true,
    },
  });
  if (!org) throw new DomainError("LOCATION_NOT_FOUND");

  const services = await prisma.service.findMany({
    where: { id: { in: input.serviceIds }, organizationId: org.id, active: true },
    select: {
      id: true,
      name: true,
      priceCents: true,
      durationMin: true,
      bufferMin: true,
      commissionPct: true,
    },
  });
  if (services.length !== input.serviceIds.length) throw new DomainError("SERVICE_NOT_FOUND");

  // Preserva a ordem escolhida pelo cliente (corte antes da barba, etc.).
  const ordered = input.serviceIds
    .map((id) => services.find((s) => s.id === id))
    .filter((s): s is (typeof services)[number] => Boolean(s));

  const startMin = hhmmToMinutes(input.time);
  const startsAt = fromLocal(input.date, startMin, org.timezone);

  /**
   * Revalidação obrigatória: a grade que o cliente viu pode ter minutos de
   * idade. Quem decide se o horário existe é o servidor, agora.
   */
  const slots = await findAvailableSlots({
    organizationId: org.id,
    locationId: input.locationId,
    serviceIds: input.serviceIds,
    barberId: input.barberId ?? null,
    date: input.date,
  });

  const slot = slots.find((s) => s.startMin === startMin);
  if (!slot) throw new DomainError("BOOKING_SLOT_UNAVAILABLE");

  const chosenBarberId = input.barberId ?? pickLeastBusy(slot.barberIds);
  if (!chosenBarberId || !slot.barberIds.includes(chosenBarberId)) {
    throw new DomainError("BARBER_NOT_AVAILABLE");
  }

  const barber = await prisma.barber.findFirst({
    where: { id: chosenBarberId, organizationId: org.id, active: true },
    select: { id: true, commissionPct: true },
  });
  if (!barber) throw new DomainError("BARBER_NOT_AVAILABLE");

  const priced: PricedService[] = ordered.map((s) => ({
    id: s.id,
    name: s.name,
    priceCents: s.priceCents,
    durationMin: s.durationMin,
    bufferMin: s.bufferMin,
    commissionPct: s.commissionPct ?? barber.commissionPct,
  }));

  const totals = quote(priced, {
    requireDeposit: org.requireDeposit,
    depositPercent: org.depositPercent,
  });

  const endsAt = new Date(startsAt.getTime() + totals.durationMin * 60000);
  // O buffer bloqueia a agenda mas não aparece para o cliente como duração.
  const blockUntil = new Date(endsAt.getTime() + totals.bufferMin * 60000);

  const code = generateBookingCode();
  const manageToken = generateManageToken(config.BOOKING_TOKEN_SECRET);

  const appointment = await prisma.$transaction(
    async (tx) => {
      /**
       * Segunda verificação, agora dentro da transação e com lock de leitura.
       * Fecha a janela de corrida entre a checagem acima e o INSERT: se dois
       * pedidos chegarem no mesmo milissegundo, o segundo enxerga o primeiro.
       */
      await tx.$executeRaw`SELECT id FROM barbers WHERE id = ${chosenBarberId}::uuid FOR UPDATE`;

      const conflict = await tx.appointment.findFirst({
        where: {
          barberId: chosenBarberId,
          status: { in: BLOCKING_STATUSES },
          startsAt: { lt: blockUntil },
          endsAt: { gt: startsAt },
        },
        select: { id: true },
      });
      if (conflict) throw new DomainError("BOOKING_SLOT_UNAVAILABLE");

      // Cliente sem cadastro: cria na hora ou reaproveita pelo telefone.
      const client = await tx.client.upsert({
        where: { organizationId_phone: { organizationId: org.id, phone } },
        create: {
          organizationId: org.id,
          name: input.client.name.trim(),
          phone,
          email: input.client.email?.trim() || null,
          document: input.client.document?.trim() || null,
          marketingOptIn: input.client.marketingOptIn,
          tags: ["Novo cliente"],
        },
        update: {
          // Não sobrescreve dados bons com vazio numa reserva rápida.
          name: input.client.name.trim(),
          ...(input.client.email ? { email: input.client.email.trim() } : {}),
          ...(input.client.document ? { document: input.client.document.trim() } : {}),
          marketingOptIn: input.client.marketingOptIn,
        },
      });

      return tx.appointment.create({
        data: {
          organizationId: org.id,
          locationId: input.locationId,
          barberId: chosenBarberId,
          clientId: client.id,
          code,
          manageToken,
          startsAt,
          endsAt: blockUntil,
          status: "CONFIRMED",
          channel: input.channel ?? "ONLINE",
          totalCents: totals.totalCents,
          depositCents: totals.depositCents,
          clientNote: input.client.note?.trim() || null,
          services: {
            create: priced.map((s, index) => ({
              serviceId: s.id,
              nameSnapshot: s.name,
              priceCents: s.priceCents,
              durationMin: s.durationMin,
              commissionPct: s.commissionPct,
              position: index,
            })),
          },
        },
        include: { client: true, location: true, barber: true, services: true },
      });
    },
    { isolationLevel: "Serializable", timeout: 10_000 },
  );

  await recordAudit({
    organizationId: org.id,
    actorType: "guest",
    action: "appointment.created",
    entity: "appointment",
    entityId: appointment.id,
    metadata: { channel: input.channel ?? "ONLINE", code },
    ip: input.ip ?? null,
  });

  const manageUrl = `${config.NEXT_PUBLIC_APP_URL}/b/${manageToken}`;

  await enqueueMessage({
    organizationId: org.id,
    clientId: appointment.clientId,
    template: "BOOKING_CONFIRMED",
    toPhone: phone,
    variables: {
      nome: appointment.client.name.split(" ")[0] ?? appointment.client.name,
      servico: appointment.services.map((s) => s.nameSnapshot).join(" + "),
      profissional: appointment.barber.name,
      unidade: appointment.location.name,
      data: input.date.split("-").reverse().join("/"),
      hora: input.time,
      link: manageUrl,
    },
  });

  return { appointmentId: appointment.id, code, manageToken, manageUrl };
}

// ---------------------------------------------------------------------------
// Cancelamento e remarcação — também sem login, via token do link
// ---------------------------------------------------------------------------

export async function cancelBooking(params: {
  manageToken: string;
  reason?: string | null;
  by: "client" | "staff";
  actorId?: string | null;
}): Promise<void> {
  const appointment = await prisma.appointment.findUnique({
    where: { manageToken: params.manageToken },
    include: {
      organization: { select: { cancelFreeUntilHours: true, timezone: true } },
      client: { select: { id: true, phone: true, name: true } },
    },
  });
  if (!appointment) throw new DomainError("APPOINTMENT_NOT_FOUND");
  if (!canTransition(appointment.status, "CANCELLED")) {
    throw new DomainError("INVALID_STATUS_TRANSITION");
  }

  // A janela de cortesia vale para o cliente; a equipe cancela sempre.
  if (params.by === "client") {
    const hoursUntil = (appointment.startsAt.getTime() - Date.now()) / 3_600_000;
    if (hoursUntil < appointment.organization.cancelFreeUntilHours) {
      throw new DomainError("CANCELLATION_WINDOW_CLOSED");
    }
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelledBy: params.by,
      cancelReason: params.reason?.trim() || null,
    },
  });

  await recordAudit({
    organizationId: appointment.organizationId,
    actorType: params.by,
    actorId: params.actorId ?? null,
    action: "appointment.cancelled",
    entity: "appointment",
    entityId: appointment.id,
    metadata: { reason: params.reason ?? null },
  });

  await notifyWaitlist(appointment.organizationId, appointment.locationId, appointment.startsAt);
}

export async function rescheduleBooking(params: {
  manageToken: string;
  date: LocalDate;
  time: string;
  barberId?: string | null;
}): Promise<void> {
  const appointment = await prisma.appointment.findUnique({
    where: { manageToken: params.manageToken },
    include: {
      services: true,
      organization: { select: { id: true, timezone: true } },
    },
  });
  if (!appointment) throw new DomainError("APPOINTMENT_NOT_FOUND");
  if (["COMPLETED", "CANCELLED", "NO_SHOW"].includes(appointment.status)) {
    throw new DomainError("INVALID_STATUS_TRANSITION");
  }

  const serviceIds = appointment.services
    .sort((a, b) => a.position - b.position)
    .map((s) => s.serviceId);

  const startMin = hhmmToMinutes(params.time);
  const targetBarberId = params.barberId ?? appointment.barberId;

  const slots = await findAvailableSlots({
    organizationId: appointment.organizationId,
    locationId: appointment.locationId,
    serviceIds,
    barberId: targetBarberId,
    date: params.date,
  });

  // O próprio agendamento ocupa o horário atual: se o cliente remarcar para o
  // mesmo slot, o motor não o oferece. Tratamos isso como no-op válido.
  const slot = slots.find((s) => s.startMin === startMin);
  const isSameSlot =
    appointment.barberId === targetBarberId &&
    appointment.startsAt.getTime() === fromLocal(params.date, startMin, appointment.organization.timezone).getTime();

  if (!slot && !isSameSlot) throw new DomainError("BOOKING_SLOT_UNAVAILABLE");

  const startsAt = fromLocal(params.date, startMin, appointment.organization.timezone);
  const durationMin = appointment.services.reduce((sum, s) => sum + s.durationMin, 0);
  const previousStart = appointment.startsAt;

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: {
      startsAt,
      endsAt: new Date(startsAt.getTime() + durationMin * 60000),
      barberId: targetBarberId,
      status: "CONFIRMED",
      reminder24hSentAt: null,
      reminder2hSentAt: null,
    },
  });

  await recordAudit({
    organizationId: appointment.organizationId,
    actorType: "client",
    action: "appointment.rescheduled",
    entity: "appointment",
    entityId: appointment.id,
    metadata: { from: previousStart.toISOString(), to: startsAt.toISOString() },
  });
}

/**
 * Distribui a demanda de "qualquer profissional" em vez de sempre entregar
 * o primeiro da lista. Mantém a fila justa entre a equipe.
 */
function pickLeastBusy(barberIds: string[]): string | undefined {
  if (barberIds.length <= 1) return barberIds[0];
  return barberIds[Math.floor(Math.random() * barberIds.length)];
}

/** Ao liberar um horário, avisa quem estava na lista de espera. */
async function notifyWaitlist(
  organizationId: string,
  locationId: string,
  startsAt: Date,
): Promise<void> {
  const entries = await prisma.waitlistEntry.findMany({
    where: { organizationId, locationId, resolvedAt: null, notifiedAt: null },
    include: { client: { select: { id: true, name: true, phone: true } } },
    orderBy: { createdAt: "asc" },
    take: 5,
  });

  for (const entry of entries) {
    await enqueueMessage({
      organizationId,
      clientId: entry.clientId,
      template: "WAITLIST_SLOT_OPEN",
      toPhone: entry.client.phone,
      variables: {
        nome: entry.client.name.split(" ")[0] ?? entry.client.name,
        data: startsAt.toISOString(),
      },
    });
    await prisma.waitlistEntry.update({
      where: { id: entry.id },
      data: { notifiedAt: new Date() },
    });
  }
}

export type AppointmentWithRelations = Prisma.AppointmentGetPayload<{
  include: { client: true; barber: true; location: true; services: true };
}>;

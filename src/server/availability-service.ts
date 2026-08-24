import { prisma } from "@/lib/prisma";
import { BLOCKING_STATUSES } from "@/domain/appointment-status";
import {
  type BarberAvailabilityInput,
  type BusyInput,
  type Slot,
  getAvailableSlots,
} from "@/domain/availability";
import { DomainError } from "@/domain/errors";
import { type LocalDate, addDays, fromLocal, toLocalDate } from "@/domain/time";

/**
 * Ponte entre o banco e o motor puro de disponibilidade.
 *
 * Responsabilidade única: carregar o estado do dia e converter instantes UTC
 * para minutos locais. Nenhuma regra de negócio mora aqui.
 */

export type SlotQuery = {
  organizationId: string;
  locationId: string;
  serviceIds: string[];
  barberId?: string | null;
  date: LocalDate;
  now?: Date;
};

export type DaySlots = {
  date: LocalDate;
  slots: Slot[];
};

export async function findAvailableSlots(query: SlotQuery): Promise<Slot[]> {
  const now = query.now ?? new Date();

  const org = await prisma.organization.findUnique({
    where: { id: query.organizationId },
    select: {
      timezone: true,
      slotStepMinutes: true,
      minLeadTimeMinutes: true,
      maxAdvanceDays: true,
    },
  });
  if (!org) throw new DomainError("LOCATION_NOT_FOUND");

  const location = await prisma.location.findFirst({
    where: { id: query.locationId, organizationId: query.organizationId, active: true },
    select: { id: true, businessHours: true },
  });
  if (!location) throw new DomainError("LOCATION_NOT_FOUND");

  const services = await prisma.service.findMany({
    where: {
      id: { in: query.serviceIds },
      organizationId: query.organizationId,
      active: true,
    },
    select: { id: true, durationMin: true, bufferMin: true },
  });
  if (services.length !== query.serviceIds.length) throw new DomainError("SERVICE_NOT_FOUND");

  const durationMin = services.reduce((sum, s) => sum + s.durationMin, 0);
  const bufferMin = Math.max(0, ...services.map((s) => s.bufferMin));

  // Só entram barbeiros habilitados em TODOS os serviços escolhidos.
  const barbers = await prisma.barber.findMany({
    where: {
      organizationId: query.organizationId,
      locationId: query.locationId,
      active: true,
      ...(query.barberId ? { id: query.barberId } : {}),
      AND: query.serviceIds.map((serviceId) => ({ services: { some: { serviceId } } })),
    },
    select: { id: true, workingHours: true },
  });
  if (barbers.length === 0) return [];

  const barberIds = barbers.map((b) => b.id);
  const dayStart = fromLocal(query.date, 0, org.timezone);
  const dayEnd = fromLocal(addDays(query.date, 1), 0, org.timezone);

  const [appointments, blocks, timeOff] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        organizationId: query.organizationId,
        barberId: { in: barberIds },
        status: { in: BLOCKING_STATUSES },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { barberId: true, startsAt: true, endsAt: true },
    }),
    prisma.blockedTime.findMany({
      where: {
        locationId: query.locationId,
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { barberId: true, startsAt: true, endsAt: true },
    }),
    prisma.timeOff.findMany({
      where: {
        barberId: { in: barberIds },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { barberId: true, startsAt: true, endsAt: true },
    }),
  ]);

  const toBusy = (startsAt: Date, endsAt: Date): BusyInput => ({
    start: clampToDay(startsAt, dayStart, org.timezone),
    end: clampToDay(endsAt, dayEnd, org.timezone, true),
  });

  const busyByBarber = new Map<string, BusyInput[]>();
  const push = (barberId: string, range: BusyInput) => {
    const list = busyByBarber.get(barberId);
    if (list) list.push(range);
    else busyByBarber.set(barberId, [range]);
  };

  for (const a of appointments) push(a.barberId, toBusy(a.startsAt, a.endsAt));
  for (const t of timeOff) push(t.barberId, toBusy(t.startsAt, t.endsAt));

  const locationBusy: BusyInput[] = [];
  for (const b of blocks) {
    const range = toBusy(b.startsAt, b.endsAt);
    if (b.barberId) push(b.barberId, range);
    else locationBusy.push(range);
  }

  const barberInputs: BarberAvailabilityInput[] = barbers.map((b) => ({
    barberId: b.id,
    workingHours: b.workingHours,
    busy: busyByBarber.get(b.id) ?? [],
  }));

  return getAvailableSlots({
    date: query.date,
    timezone: org.timezone,
    now,
    durationMin,
    bufferMin,
    slotStepMin: org.slotStepMinutes,
    minLeadTimeMinutes: org.minLeadTimeMinutes,
    maxAdvanceDays: org.maxAdvanceDays,
    businessHours: location.businessHours,
    barbers: barberInputs,
    locationBusy,
  });
}

/**
 * Grade de vários dias — usada pelas abas "HOJE / AMANHÃ / QUA 26…" e pelo
 * modo "primeiro horário livre".
 */
export async function findSlotsForRange(
  query: Omit<SlotQuery, "date"> & { startDate: LocalDate; days: number },
): Promise<DaySlots[]> {
  const dates = Array.from({ length: query.days }, (_, i) => addDays(query.startDate, i));
  const results = await Promise.all(
    dates.map(async (date) => ({ date, slots: await findAvailableSlots({ ...query, date }) })),
  );
  return results;
}

/** Primeiro horário livre a partir de hoje — atalho de "Qualquer profissional". */
export async function findFirstAvailable(
  query: Omit<SlotQuery, "date"> & { horizonDays?: number },
): Promise<{ date: LocalDate; slot: Slot } | null> {
  const org = await prisma.organization.findUnique({
    where: { id: query.organizationId },
    select: { timezone: true },
  });
  if (!org) throw new DomainError("LOCATION_NOT_FOUND");

  const now = query.now ?? new Date();
  const today = toLocalDate(now, org.timezone);
  const horizon = query.horizonDays ?? 30;

  for (let i = 0; i < horizon; i += 1) {
    const date = addDays(today, i);
    const slots = await findAvailableSlots({ ...query, date });
    const first = slots[0];
    if (first) return { date, slot: first };
  }
  return null;
}

/**
 * Recorta um intervalo que atravessa a meia-noite para dentro do dia
 * consultado, em minutos locais.
 */
function clampToDay(instant: Date, boundary: Date, timezone: string, isEnd = false): number {
  if (!isEnd && instant.getTime() <= boundary.getTime()) return 0;
  if (isEnd && instant.getTime() >= boundary.getTime()) return 1440;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(instant);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

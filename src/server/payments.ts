import type { PaymentMethod } from "@prisma/client";

import { DomainError } from "@/domain/errors";
import { commissionFor } from "@/domain/pricing";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "./audit";

/**
 * Pagamento e fechamento do atendimento.
 *
 * A interface `PaymentGateway` existe para o sinal/pagamento antecipado.
 * O provider "mock" NÃO simula aprovação: ele devolve um pedido pendente que
 * só vira PAID quando alguém registra o recebimento. Nada de dinheiro
 * imaginário no relatório do dono.
 */

export interface PaymentGateway {
  readonly name: string;
  createCharge(params: {
    amountCents: number;
    description: string;
    appointmentId: string;
  }): Promise<{ externalId: string; checkoutUrl?: string; qrCode?: string }>;
}

class ManualGateway implements PaymentGateway {
  readonly name = "manual";

  async createCharge(params: { amountCents: number; appointmentId: string }) {
    return { externalId: `manual_${params.appointmentId}` };
  }
}

let gateway: PaymentGateway = new ManualGateway();

export function setPaymentGateway(next: PaymentGateway): void {
  gateway = next;
}

export function currentGateway(): PaymentGateway {
  return gateway;
}

/**
 * Fecha o atendimento: registra o pagamento, gera a comissão e atualiza os
 * agregados do cliente. Tudo numa transação — financeiro não pode ficar
 * meio gravado.
 */
export async function settleAppointment(params: {
  appointmentId: string;
  method: PaymentMethod;
  tipCents?: number;
  discountCents?: number;
  actorId?: string | null;
}): Promise<{ totalCents: number; commissionCents: number }> {
  const appointment = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    include: { services: true, barber: { select: { id: true, commissionPct: true } } },
  });
  if (!appointment) throw new DomainError("APPOINTMENT_NOT_FOUND");
  if (appointment.status === "CANCELLED" || appointment.status === "NO_SHOW") {
    throw new DomainError("INVALID_STATUS_TRANSITION");
  }

  const tipCents = params.tipCents ?? 0;
  const discountCents = params.discountCents ?? 0;
  const serviceCents = appointment.services.reduce((sum, s) => sum + s.priceCents, 0);
  const netCents = Math.max(0, serviceCents - discountCents);
  const chargedCents = netCents + tipCents;

  // Comissão incide sobre o serviço líquido; gorjeta vai integral ao barbeiro.
  const commissionCents =
    appointment.services.reduce((sum, s) => {
      const share = serviceCents > 0 ? s.priceCents / serviceCents : 0;
      return sum + commissionFor(Math.round(netCents * share), s.commissionPct);
    }, 0) + tipCents;

  const result = await prisma.$transaction(async (tx) => {
    await tx.payment.create({
      data: {
        organizationId: appointment.organizationId,
        appointmentId: appointment.id,
        kind: appointment.depositCents > 0 ? "REMAINDER" : "FULL",
        method: params.method,
        status: "PAID",
        amountCents: chargedCents,
        tipCents,
        discountCents,
        paidAt: new Date(),
      },
    });

    await tx.commission.create({
      data: {
        appointmentId: appointment.id,
        barberId: appointment.barberId,
        baseCents: netCents,
        percent: appointment.barber.commissionPct,
        amountCents: commissionCents,
      },
    });

    await tx.appointment.update({
      where: { id: appointment.id },
      data: { status: "COMPLETED", completedAt: new Date(), totalCents: chargedCents },
    });

    await tx.client.update({
      where: { id: appointment.clientId },
      data: {
        visitsCount: { increment: 1 },
        totalSpentCents: { increment: chargedCents },
        lastVisitAt: new Date(),
      },
    });

    await tx.barber.update({
      where: { id: appointment.barberId },
      data: { servedCount: { increment: 1 } },
    });

    return { totalCents: chargedCents, commissionCents };
  });

  await recordAudit({
    organizationId: appointment.organizationId,
    actorType: "staff",
    actorId: params.actorId ?? null,
    action: "appointment.settled",
    entity: "appointment",
    entityId: appointment.id,
    metadata: { method: params.method, total: chargedCents },
  });

  return result;
}

import { NextResponse } from "next/server";
import { z } from "zod";

import { DomainError } from "@/domain/errors";
import { clientIp, handleApiError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { createBooking } from "@/server/booking-service";

export const dynamic = "force-dynamic";

/**
 * Schema do agendamento público.
 *
 * Repare no que NÃO está aqui: senha, confirmação de senha, aceite de conta.
 * O cliente entrega o mínimo necessário para a barbearia conseguir atendê-lo
 * e avisá-lo — nada além disso (princípio da minimização, LGPD art. 6º, III).
 */
const bodySchema = z.object({
  organizationId: z.string().uuid(),
  locationId: z.string().uuid(),
  serviceIds: z.array(z.string().uuid()).min(1).max(4),
  barberId: z.string().uuid().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  client: z.object({
    name: z.string().trim().min(2, "Informe seu nome").max(120),
    phone: z.string().trim().min(10, "Informe seu WhatsApp com DDD"),
    email: z.string().email("E-mail inválido").optional().or(z.literal("")),
    document: z.string().trim().max(20).optional().or(z.literal("")),
    note: z.string().trim().max(500).optional().or(z.literal("")),
    marketingOptIn: z.boolean().default(false),
  }),
});

/** POST /api/appointments — cria o agendamento. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    if (!rateLimit(`booking:${ip}`, 8, 60_000)) throw new DomainError("RATE_LIMITED");

    const body = bodySchema.parse(await request.json());

    const result = await createBooking({
      organizationId: body.organizationId,
      locationId: body.locationId,
      serviceIds: body.serviceIds,
      barberId: body.barberId ?? null,
      date: body.date,
      time: body.time,
      client: {
        name: body.client.name,
        phone: body.client.phone,
        email: body.client.email || null,
        document: body.client.document || null,
        note: body.client.note || null,
        marketingOptIn: body.client.marketingOptIn,
      },
      channel: "ONLINE",
      ip,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

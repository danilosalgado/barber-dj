import { NextResponse } from "next/server";
import { z } from "zod";

import { DomainError } from "@/domain/errors";
import { toLocalDate } from "@/domain/time";
import { clientIp, handleApiError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { resolveOrganization } from "@/server/admin-queries";
import { runAssistant } from "@/server/assistant/agent";

export const dynamic = "force-dynamic";

/**
 * Histórico curto o bastante para não custar caro em tokens a cada troca —
 * o assistente é uma consulta rápida entre um cliente e outro, não um chat
 * de sessão longa.
 */
const bodySchema = z.object({
  message: z.string().trim().min(1, "Digite uma pergunta.").max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(4000),
      }),
    )
    .max(16)
    .default([]),
});

/** POST /api/admin/assistant — pergunta ao assistente de IA do painel. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    if (!rateLimit(`assistant:${ip}`, 15, 60_000)) throw new DomainError("RATE_LIMITED");

    const body = bodySchema.parse(await request.json());

    // Modo demonstração, igual ao resto do painel: opera sobre a primeira
    // organização do banco até a autenticação ser plugada.
    const org = await resolveOrganization();
    if (!org) throw new DomainError("VALIDATION_ERROR", { details: [{ field: "organization", message: "Nenhuma barbearia cadastrada." }] });

    const { reply, trace } = await runAssistant({
      organizationId: org.id,
      timezone: org.timezone,
      orgName: org.name,
      todayLocal: toLocalDate(new Date(), org.timezone),
      message: body.message,
      history: body.history,
    });

    return NextResponse.json({ reply, trace });
  } catch (error) {
    return handleApiError(error);
  }
}

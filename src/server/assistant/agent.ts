import Anthropic from "@anthropic-ai/sdk";
import { ZodError } from "zod";

import { DomainError } from "@/domain/errors";
import { env } from "@/lib/env";
import { ASSISTANT_TOOLS, runAssistantTool, type ToolContext } from "@/server/assistant/tools";

/**
 * Agente de IA do painel: um loop de tool-use sobre a Anthropic Messages API.
 *
 * O modelo só enxerga as ferramentas de `assistant/tools.ts` (todas
 * somente-leitura). Cada rodada em que ele pede uma ferramenta, executamos
 * TODAS as chamadas daquela rodada (o modelo pode pedir mais de uma em
 * paralelo) e devolvemos os resultados antes de deixá-lo continuar — até ele
 * parar de pedir ferramentas ou estourar `MAX_TOOL_ROUNDS`.
 */

const MAX_TOOL_ROUNDS = 6;
const MAX_TOKENS = 1024;

let cachedClient: Anthropic | null = null;

function anthropicClient(): Anthropic {
  const apiKey = env().ANTHROPIC_API_KEY;
  if (!apiKey) throw new DomainError("AI_NOT_CONFIGURED");
  if (!cachedClient) cachedClient = new Anthropic({ apiKey });
  return cachedClient;
}

export type AssistantTurn = { role: "user" | "assistant"; text: string };
export type ToolTrace = { name: string; input: unknown };

function buildSystemPrompt(params: { orgName: string; timezone: string; todayLocal: string }): string {
  return [
    `Você é o assistente de IA do painel administrativo da barbearia "${params.orgName}" (BARBER OS).`,
    `Fuso horário da barbearia: ${params.timezone}. Data de hoje: ${params.todayLocal}.`,
    "Responda sempre em português do Brasil, de forma direta — o dono geralmente está entre um cliente e outro.",
    "Consulte as ferramentas antes de responder qualquer pergunta sobre números, agenda ou clientes. Nunca invente valor, nome ou horário.",
    "Você só tem acesso de LEITURA. Não é capaz de cancelar, remarcar, enviar WhatsApp ou registrar pagamento — se pedirem uma dessas ações, explique que precisa ser feita no painel (Agenda ou Clientes) e não finja tê-la realizado.",
    "Prefira listas curtas a parágrafos densos quando houver mais de um dado para mostrar.",
  ].join(" ");
}

/** Erro de ferramenta legível para o modelo — sem stack trace, sem detalhe interno. */
function toolErrorMessage(error: unknown): string {
  if (error instanceof DomainError) return error.message;
  if (error instanceof ZodError) {
    return `Parâmetros inválidos: ${error.issues.map((i) => i.message).join("; ")}`;
  }
  return "Falha ao consultar os dados. Tente reformular o pedido.";
}

export async function runAssistant(params: {
  organizationId: string;
  timezone: string;
  orgName: string;
  todayLocal: string;
  message: string;
  history: AssistantTurn[];
}): Promise<{ reply: string; trace: ToolTrace[] }> {
  const ctx: ToolContext = { organizationId: params.organizationId, timezone: params.timezone };
  const model = env().ANTHROPIC_MODEL;
  const system = buildSystemPrompt(params);

  const messages: Anthropic.MessageParam[] = [
    ...params.history.map((turn): Anthropic.MessageParam => ({ role: turn.role, content: turn.text })),
    { role: "user", content: params.message },
  ];

  const trace: ToolTrace[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let response: Anthropic.Message;
    try {
      response = await anthropicClient().messages.create({
        model,
        max_tokens: MAX_TOKENS,
        system,
        tools: ASSISTANT_TOOLS as unknown as Anthropic.Tool[],
        messages,
      });
    } catch (error) {
      if (error instanceof DomainError) throw error;
      console.error("[assistant] falha ao chamar a Anthropic API", error);
      throw new DomainError("AI_UNAVAILABLE");
    }

    const toolUses = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );

    if (response.stop_reason !== "tool_use" || toolUses.length === 0 || round === MAX_TOOL_ROUNDS) {
      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
      return { reply: text || "Não consegui gerar uma resposta agora. Tente novamente.", trace };
    }

    // `response.content` é `ContentBlock[]`, não `ContentBlockParam[]` — as duas
    // famílias de tipos são estruturalmente compatíveis para o que enviamos de
    // volta, mas não nominalmente idênticas (ex.: citações de TextBlock usam um
    // tipo próprio). O cast é seguro porque só reenviamos o que a própria API
    // acabou de gerar.
    messages.push({ role: "assistant", content: response.content as unknown as Anthropic.ContentBlockParam[] });

    const toolResults: Anthropic.ToolResultBlockParam[] = await Promise.all(
      toolUses.map(async (toolUse): Promise<Anthropic.ToolResultBlockParam> => {
        trace.push({ name: toolUse.name, input: toolUse.input });
        try {
          const output = await runAssistantTool(toolUse.name, toolUse.input, ctx);
          return { type: "tool_result", tool_use_id: toolUse.id, content: JSON.stringify(output) };
        } catch (error) {
          return {
            type: "tool_result",
            tool_use_id: toolUse.id,
            content: toolErrorMessage(error),
            is_error: true,
          };
        }
      }),
    );

    messages.push({ role: "user", content: toolResults });
  }

  return { reply: "Não consegui concluir a consulta agora. Tente reformular a pergunta.", trace };
}

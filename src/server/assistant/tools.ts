import { z } from "zod";

import { resolveAssistantDate } from "@/domain/assistant-dates";
import { formatPhone } from "@/domain/phone";
import { formatBRL } from "@/domain/pricing";
import { toLocalDate } from "@/domain/time";
import { getAgenda, getDashboard, getInsights } from "@/server/admin-queries";
import {
  getBarberRanking,
  getClientDetail,
  getDormantClients,
  searchClients,
} from "@/server/assistant/queries";

/**
 * Ferramentas do assistente de IA do painel.
 *
 * Regra dura: só leitura. Nenhuma ferramenta cancela agendamento, envia
 * WhatsApp ou mexe em pagamento — essas ações são consequentes demais para
 * um agente de chat decidir sozinho sem confirmação humana explícita na UI.
 * O assistente informa; quem age é a pessoa por trás do painel.
 */

export type ToolContext = { organizationId: string; timezone: string };

export const ASSISTANT_TOOLS = [
  {
    name: "resumo_do_dia",
    description:
      "KPIs de hoje (faturamento, agendamentos, cancelamentos, no-show, ticket médio, serviços mais vendidos no mês) e insights acionáveis da barbearia. Sem parâmetros.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agenda_do_dia",
    description:
      "Lista os agendamentos de um dia específico: horário, cliente, profissional, serviços, status e valor.",
    input_schema: {
      type: "object",
      properties: {
        date: {
          type: "string",
          description: 'Data em AAAA-MM-DD, ou "hoje" / "amanhã" / "ontem". Padrão: hoje.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "buscar_clientes",
    description: "Busca clientes pelo nome ou telefone (parcial). Retorna nome, telefone, visitas e gasto total.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Nome ou telefone (ou parte) do cliente." },
        limit: { type: "integer", description: "Máximo de resultados (padrão 10)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "historico_cliente",
    description: "Histórico de um cliente específico: dados de contato e os últimos agendamentos.",
    input_schema: {
      type: "object",
      properties: {
        clientId: { type: "string", description: "ID do cliente, se conhecido." },
        phone: { type: "string", description: "Telefone do cliente, se o ID não for conhecido." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ranking_profissionais",
    description: "Ranking de profissionais por faturamento e número de atendimentos concluídos num período.",
    input_schema: {
      type: "object",
      properties: {
        days: { type: "integer", description: "Janela em dias para trás (padrão 30, máx. 90)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "clientes_inativos",
    description:
      "Clientes que não voltam há N dias e aceitam contato de marketing — candidatos a uma campanha de reativação. Apenas lista; não envia nada.",
    input_schema: {
      type: "object",
      properties: {
        days: { type: "integer", description: "Dias sem visita (padrão 45)." },
        limit: { type: "integer", description: "Máximo de resultados (padrão 20)." },
      },
      additionalProperties: false,
    },
  },
] as const;

export type AssistantToolName = (typeof ASSISTANT_TOOLS)[number]["name"];

const dateArgs = z.object({ date: z.string().optional() });
const searchArgs = z.object({
  query: z.string().min(2, "Busca precisa de ao menos 2 caracteres.").max(60),
  limit: z.number().int().min(1).max(25).optional(),
});
const clientArgs = z
  .object({ clientId: z.string().uuid().optional(), phone: z.string().min(8).max(20).optional() })
  .refine((v) => v.clientId ?? v.phone, { message: "Informe clientId ou phone." });
const rankingArgs = z.object({ days: z.number().int().min(1).max(90).optional() });
const dormantArgs = z.object({
  days: z.number().int().min(7).max(365).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export async function runAssistantTool(
  name: AssistantToolName | (string & {}),
  rawInput: unknown,
  ctx: ToolContext,
): Promise<unknown> {
  switch (name) {
    case "resumo_do_dia": {
      const [dashboard, insights] = await Promise.all([
        getDashboard(ctx.organizationId, ctx.timezone),
        getInsights(ctx.organizationId),
      ]);
      return {
        data: dashboard.date,
        faturamentoHoje: formatBRL(dashboard.revenueTodayCents),
        faturamentoMes: formatBRL(dashboard.revenueMonthCents),
        agendamentosHoje: dashboard.appointmentsToday,
        concluidosHoje: dashboard.completedToday,
        canceladosHoje: dashboard.cancelledToday,
        noShowHoje: dashboard.noShowToday,
        noShowMes: dashboard.noShowMonth,
        novosClientesHoje: dashboard.newClientsToday,
        ticketMedio: formatBRL(dashboard.averageTicketCents),
        servicosMaisVendidosNoMes: dashboard.topServices.map((s) => ({
          nome: s.name,
          quantidade: s.count,
          faturamento: formatBRL(s.revenueCents),
        })),
        insights: insights.map((i) => i.text),
      };
    }

    case "agenda_do_dia": {
      const input = dateArgs.parse(rawInput ?? {});
      const today = toLocalDate(new Date(), ctx.timezone);
      const date = resolveAssistantDate(input.date, today);
      const appointments = await getAgenda(ctx.organizationId, ctx.timezone, date);
      return {
        data: date,
        total: appointments.length,
        agendamentos: appointments.map((a) => ({
          horario: a.startsAt.toISOString(),
          cliente: a.client.name,
          profissional: a.barber.name,
          unidade: a.location.name,
          servicos: a.services.map((s) => s.nameSnapshot),
          status: a.status,
          valor: formatBRL(a.totalCents),
        })),
      };
    }

    case "buscar_clientes": {
      const input = searchArgs.parse(rawInput);
      const clients = await searchClients(ctx.organizationId, input.query, input.limit ?? 10);
      return clients.map((c) => ({
        id: c.id,
        nome: c.name,
        telefone: formatPhone(c.phone),
        visitas: c.visitsCount,
        gastoTotal: formatBRL(c.totalSpentCents),
        ultimaVisita: c.lastVisitAt?.toISOString() ?? null,
        tags: c.tags,
      }));
    }

    case "historico_cliente": {
      const input = clientArgs.parse(rawInput);
      const result = await getClientDetail(ctx.organizationId, input);
      if (!result) return { encontrado: false };
      return {
        encontrado: true,
        cliente: {
          id: result.client.id,
          nome: result.client.name,
          telefone: formatPhone(result.client.phone),
          visitas: result.client.visitsCount,
          gastoTotal: formatBRL(result.client.totalSpentCents),
          ultimaVisita: result.client.lastVisitAt?.toISOString() ?? null,
          notas: result.client.notes,
        },
        agendamentos: result.appointments.map((a) => ({
          data: a.startsAt.toISOString(),
          profissional: a.barber.name,
          servicos: a.services.map((s) => s.nameSnapshot),
          status: a.status,
          valor: formatBRL(a.totalCents),
        })),
      };
    }

    case "ranking_profissionais": {
      const input = rankingArgs.parse(rawInput ?? {});
      const days = input.days ?? 30;
      const since = new Date(Date.now() - days * 86_400_000);
      const ranking = await getBarberRanking(ctx.organizationId, since);
      return {
        periodoDias: days,
        ranking: ranking.map((r) => ({
          profissional: r.name,
          atendimentos: r.appointments,
          faturamento: formatBRL(r.revenueCents),
        })),
      };
    }

    case "clientes_inativos": {
      const input = dormantArgs.parse(rawInput ?? {});
      const days = input.days ?? 45;
      const since = new Date(Date.now() - days * 86_400_000);
      const clients = await getDormantClients(ctx.organizationId, since, input.limit ?? 20);
      return {
        diasSemVisita: days,
        clientes: clients.map((c) => ({
          nome: c.name,
          telefone: formatPhone(c.phone),
          visitas: c.visitsCount,
          gastoTotal: formatBRL(c.totalSpentCents),
          ultimaVisita: c.lastVisitAt?.toISOString() ?? null,
        })),
      };
    }

    default:
      throw new Error(`Ferramenta desconhecida: ${name}`);
  }
}

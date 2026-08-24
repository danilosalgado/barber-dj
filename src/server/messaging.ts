import type { MessageTemplate } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/**
 * Camada de mensageria.
 *
 * O provedor é abstraído de propósito: hoje grava em `outbound_messages` e
 * loga; amanhã troca-se a implementação de `WhatsAppProvider` por Meta Cloud
 * API, Twilio ou Evolution sem tocar em nenhuma regra de negócio.
 *
 * IMPORTANTE: nada aqui finge ter enviado mensagem. A fila registra o estado
 * real (QUEUED até um provider de verdade confirmar o envio).
 */

export interface WhatsAppProvider {
  readonly name: string;
  send(message: { to: string; body: string; template: MessageTemplate }): Promise<{
    ok: boolean;
    providerId?: string;
    error?: string;
  }>;
}

/** Provider padrão de desenvolvimento: apenas registra. */
class LogProvider implements WhatsAppProvider {
  readonly name = "log";

  async send(message: { to: string; body: string }) {
    console.info(`[whatsapp:log] -> ${message.to}\n${message.body}`);
    return { ok: true, providerId: `log_${Date.now()}` };
  }
}

let provider: WhatsAppProvider = new LogProvider();

export function setWhatsAppProvider(next: WhatsAppProvider): void {
  provider = next;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

type Vars = Record<string, string>;

const TEMPLATES: Record<MessageTemplate, (v: Vars) => string> = {
  BOOKING_CONFIRMED: (v) =>
    `Olá, ${v.nome}! Seu horário está confirmado.\n\n${v.servico}\n${v.data} às ${v.hora}\ncom ${v.profissional} — ${v.unidade}\n\nPrecisa remarcar ou cancelar? ${v.link}`,
  REMINDER_24H: (v) =>
    `${v.nome}, seu horário é amanhã às ${v.hora}, com ${v.profissional}.\nSe precisar mudar, use este link: ${v.link}`,
  REMINDER_2H: (v) =>
    `${v.nome}, seu horário é hoje às ${v.hora}. Te esperamos na ${v.unidade}.`,
  CANCELLED: (v) => `${v.nome}, seu horário de ${v.data} às ${v.hora} foi cancelado.`,
  RESCHEDULED: (v) =>
    `${v.nome}, seu horário foi remarcado para ${v.data} às ${v.hora}, com ${v.profissional}.`,
  POST_SERVICE: (v) =>
    `${v.nome}, obrigado pela visita! Como foi seu atendimento?\nDeixe sua nota: ${v.link}`,
  WINBACK: (v) =>
    `${v.nome}, faz ${v.dias} dias desde seu último corte. Quer reservar o próximo?\n${v.link}`,
  BIRTHDAY: (v) =>
    `Feliz aniversário, ${v.nome}! Use o cupom ${v.cupom} no seu próximo horário.`,
  WAITLIST_SLOT_OPEN: (v) =>
    `${v.nome}, abriu um horário na data que você queria. Quem confirmar primeiro fica com ele: ${v.link}`,
};

export function renderTemplate(template: MessageTemplate, variables: Vars): string {
  return TEMPLATES[template](variables);
}

/**
 * Coloca a mensagem na fila e tenta entregar.
 * Nunca lança — comunicação é efeito colateral, não pode quebrar o
 * agendamento que o cliente acabou de fazer.
 */
export async function enqueueMessage(params: {
  organizationId: string;
  clientId?: string | null;
  template: MessageTemplate;
  toPhone: string;
  variables: Vars;
}): Promise<void> {
  try {
    const body = renderTemplate(params.template, params.variables);

    const record = await prisma.outboundMessage.create({
      data: {
        organizationId: params.organizationId,
        clientId: params.clientId ?? null,
        template: params.template,
        toPhone: params.toPhone,
        body,
        status: "QUEUED",
      },
    });

    const result = await provider.send({ to: params.toPhone, body, template: params.template });

    await prisma.outboundMessage.update({
      where: { id: record.id },
      data: result.ok
        ? { status: "SENT", sentAt: new Date(), providerId: result.providerId ?? null }
        : { status: "FAILED", error: result.error ?? "erro desconhecido" },
    });
  } catch (error) {
    console.error("[messaging] falha ao enfileirar", params.template, error);
  }
}

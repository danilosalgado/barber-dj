/**
 * Erros de domínio com código estável. O código é o contrato com o frontend;
 * a mensagem é o que o cliente lê. Nunca vaze detalhe interno na mensagem.
 */

export const ERROR_MESSAGES = {
  BOOKING_SLOT_UNAVAILABLE:
    "Esse horário acabou de ser reservado por outra pessoa. Escolha outro, por favor.",
  BOOKING_TOO_SOON: "Esse horário está muito próximo. Escolha um horário mais adiante.",
  BOOKING_TOO_FAR: "Ainda não abrimos a agenda para essa data.",
  BOOKING_WINDOW_CLOSED: "A unidade não atende nesse horário.",
  BARBER_NOT_AVAILABLE: "Esse profissional não está disponível no horário escolhido.",
  BARBER_CANNOT_PERFORM_SERVICE: "Esse profissional não executa um dos serviços escolhidos.",
  SERVICE_NOT_FOUND: "Serviço não encontrado ou indisponível.",
  LOCATION_NOT_FOUND: "Unidade não encontrada.",
  CLIENT_NOT_FOUND: "Cliente não encontrado.",
  APPOINTMENT_NOT_FOUND: "Agendamento não encontrado.",
  INVALID_STATUS_TRANSITION: "Essa ação não é possível para o estado atual do agendamento.",
  CANCELLATION_WINDOW_CLOSED:
    "O prazo de cancelamento gratuito já passou. Fale com a unidade pelo WhatsApp.",
  PAYMENT_FAILED: "Não conseguimos confirmar o pagamento. Tente novamente.",
  PERMISSION_DENIED: "Você não tem permissão para essa ação.",
  RATE_LIMITED: "Muitas tentativas seguidas. Aguarde um instante e tente de novo.",
  VALIDATION_ERROR: "Confira os dados preenchidos.",
  AI_NOT_CONFIGURED: "Assistente de IA não configurado. Defina ANTHROPIC_API_KEY no servidor.",
  AI_UNAVAILABLE: "O assistente não respondeu a tempo. Tente novamente em instantes.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, options?: { status?: number; details?: unknown }) {
    super(ERROR_MESSAGES[code]);
    this.name = "DomainError";
    this.code = code;
    this.status = options?.status ?? defaultStatus(code);
    this.details = options?.details;
  }

  toJSON() {
    return { error: { code: this.code, message: this.message, details: this.details } };
  }
}

function defaultStatus(code: ErrorCode): number {
  switch (code) {
    case "BOOKING_SLOT_UNAVAILABLE":
    case "BARBER_NOT_AVAILABLE":
    case "INVALID_STATUS_TRANSITION":
    case "CANCELLATION_WINDOW_CLOSED":
      return 409;
    case "PERMISSION_DENIED":
      return 403;
    case "RATE_LIMITED":
      return 429;
    case "AI_NOT_CONFIGURED":
      return 503;
    case "AI_UNAVAILABLE":
      return 502;
    case "SERVICE_NOT_FOUND":
    case "LOCATION_NOT_FOUND":
    case "CLIENT_NOT_FOUND":
    case "APPOINTMENT_NOT_FOUND":
      return 404;
    default:
      return 400;
  }
}

export function isDomainError(value: unknown): value is DomainError {
  return value instanceof DomainError;
}

import { z } from "zod";

/**
 * Variáveis lidas apenas no servidor. Falhar cedo é melhor do que descobrir
 * em produção que o token de agendamento estava sendo assinado com "undefined".
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  APP_TIMEZONE: z.string().default("America/Sao_Paulo"),
  BOOKING_TOKEN_SECRET: z.string().min(16),
  PAYMENT_PROVIDER: z.enum(["mock", "mercadopago", "stripe", "asaas"]).default("mock"),
  WHATSAPP_PROVIDER: z.enum(["log", "meta", "twilio", "evolution"]).default("log"),
  // Opcional: sem a chave, o assistente de IA do painel fica desligado
  // (AI_NOT_CONFIGURED) em vez de quebrar o resto da aplicação.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-5"),
});

let cached: z.infer<typeof schema> | null = null;

export function env() {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Variáveis de ambiente inválidas: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}. Confira o .env.example.`,
    );
  }
  cached = parsed.data;
  return cached;
}

import { DomainError } from "@/domain/errors";
import { addDays, type LocalDate } from "@/domain/time";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Traduz a referência de data que o modelo de IA manda ("hoje", "amanhã",
 * ISO) para uma data local concreta. Pura — recebe `today` por parâmetro em
 * vez de ler o relógio, pelo mesmo motivo do motor de disponibilidade:
 * determinismo e teste sem mockar `Date`.
 */
export function resolveAssistantDate(input: string | undefined, today: LocalDate): LocalDate {
  if (!input || input.trim() === "") return today;

  const normalized = input.trim().toLowerCase();
  if (normalized === "hoje") return today;
  if (normalized === "amanha" || normalized === "amanhã") return addDays(today, 1);
  if (normalized === "ontem") return addDays(today, -1);

  if (!ISO_DATE.test(normalized)) {
    throw new DomainError("VALIDATION_ERROR", {
      details: [
        {
          field: "date",
          message: `Data inválida: "${input}". Use AAAA-MM-DD, "hoje", "amanhã" ou "ontem".`,
        },
      ],
    });
  }
  return normalized;
}

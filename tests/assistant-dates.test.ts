import { describe, expect, it } from "vitest";

import { resolveAssistantDate } from "@/domain/assistant-dates";
import { isDomainError } from "@/domain/errors";

const TODAY = "2026-08-26";

describe("resolveAssistantDate", () => {
  it("usa hoje quando não há entrada", () => {
    expect(resolveAssistantDate(undefined, TODAY)).toBe(TODAY);
    expect(resolveAssistantDate("", TODAY)).toBe(TODAY);
    expect(resolveAssistantDate("   ", TODAY)).toBe(TODAY);
  });

  it('entende "hoje", "amanhã" (com e sem acento) e "ontem"', () => {
    expect(resolveAssistantDate("hoje", TODAY)).toBe("2026-08-26");
    expect(resolveAssistantDate("amanhã", TODAY)).toBe("2026-08-27");
    expect(resolveAssistantDate("amanha", TODAY)).toBe("2026-08-27");
    expect(resolveAssistantDate("ontem", TODAY)).toBe("2026-08-25");
  });

  it("é case-insensitive e ignora espaços nas bordas", () => {
    expect(resolveAssistantDate("  HOJE  ", TODAY)).toBe(TODAY);
    expect(resolveAssistantDate("Amanhã", TODAY)).toBe("2026-08-27");
  });

  it("aceita data explícita em AAAA-MM-DD", () => {
    expect(resolveAssistantDate("2026-12-24", TODAY)).toBe("2026-12-24");
  });

  it("cruza a virada de mês corretamente", () => {
    expect(resolveAssistantDate("amanhã", "2026-08-31")).toBe("2026-09-01");
    expect(resolveAssistantDate("ontem", "2026-09-01")).toBe("2026-08-31");
  });

  it("rejeita formato inválido com DomainError VALIDATION_ERROR", () => {
    expect(() => resolveAssistantDate("próxima sexta", TODAY)).toThrowError();
    try {
      resolveAssistantDate("32/13/2026", TODAY);
      throw new Error("deveria ter lançado");
    } catch (error) {
      expect(isDomainError(error)).toBe(true);
      if (isDomainError(error)) expect(error.code).toBe("VALIDATION_ERROR");
    }
  });
});

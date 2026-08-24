import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { DomainError, isDomainError } from "@/domain/errors";
import { InvalidPhoneError } from "@/domain/phone";

/**
 * Tradutor único de exceções -> resposta HTTP.
 * Erro inesperado nunca vaza stack trace para o cliente.
 */
export function handleApiError(error: unknown): NextResponse {
  if (isDomainError(error)) {
    return NextResponse.json(error.toJSON(), { status: error.status });
  }

  if (error instanceof ZodError) {
    const domain = new DomainError("VALIDATION_ERROR", {
      details: error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
    return NextResponse.json(domain.toJSON(), { status: 400 });
  }

  if (error instanceof InvalidPhoneError) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Informe um WhatsApp válido com DDD." } },
      { status: 400 },
    );
  }

  console.error("[api] erro não tratado", error);
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "Algo deu errado. Tente novamente." } },
    { status: 500 },
  );
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() ?? "unknown";
}

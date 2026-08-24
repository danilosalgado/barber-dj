/**
 * Telefone é a chave natural do cliente neste produto: não há cadastro
 * prévio, então dois agendamentos com o mesmo número são a mesma pessoa.
 * Por isso a normalização precisa ser rígida e única.
 */

export class InvalidPhoneError extends Error {}

/** Normaliza para E.164 sem "+", assumindo Brasil quando não há DDI. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");

  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length === 12 || digits.length === 13) {
    if (!digits.startsWith("55")) throw new InvalidPhoneError("DDI não suportado");
    return digits;
  }
  throw new InvalidPhoneError("Número de telefone inválido");
}

export function isValidPhone(raw: string): boolean {
  try {
    normalizePhone(raw);
    return true;
  } catch {
    return false;
  }
}

/** 5511987654321 -> "(11) 98765-4321" */
export function formatPhone(e164: string): string {
  const national = e164.startsWith("55") ? e164.slice(2) : e164;
  if (national.length === 11) {
    return `(${national.slice(0, 2)}) ${national.slice(2, 7)}-${national.slice(7)}`;
  }
  if (national.length === 10) {
    return `(${national.slice(0, 2)}) ${national.slice(2, 6)}-${national.slice(6)}`;
  }
  return e164;
}

/** Máscara progressiva para input controlado. */
export function maskPhoneInput(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

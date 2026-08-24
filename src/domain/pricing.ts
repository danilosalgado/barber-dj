/** Dinheiro sempre em centavos (inteiro). Formatação só na borda da UI. */

export function formatBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

export type PricedService = {
  id: string;
  name: string;
  priceCents: number;
  durationMin: number;
  bufferMin: number;
  commissionPct: number;
};

export type Quote = {
  services: PricedService[];
  subtotalCents: number;
  durationMin: number;
  bufferMin: number;
  depositCents: number;
  totalCents: number;
};

/**
 * Monta o orçamento do agendamento.
 * O buffer considerado é o do último serviço — a cadeira só é higienizada
 * uma vez no fim, não entre um serviço e outro do mesmo cliente.
 */
export function quote(
  services: PricedService[],
  options: { depositPercent?: number; requireDeposit?: boolean } = {},
): Quote {
  const subtotalCents = services.reduce((sum, s) => sum + s.priceCents, 0);
  const durationMin = services.reduce((sum, s) => sum + s.durationMin, 0);
  const bufferMin = services.length > 0 ? (services[services.length - 1]?.bufferMin ?? 0) : 0;

  const pct = options.requireDeposit ? (options.depositPercent ?? 0) : 0;
  const depositCents = pct > 0 ? Math.round((subtotalCents * pct) / 100) : 0;

  return {
    services,
    subtotalCents,
    durationMin,
    bufferMin,
    depositCents,
    totalCents: subtotalCents,
  };
}

/** Comissão do profissional sobre o valor efetivamente recebido. */
export function commissionFor(baseCents: number, percent: number): number {
  return Math.round((baseCents * percent) / 100);
}

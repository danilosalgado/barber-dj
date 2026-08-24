/**
 * Aritmética de tempo com fuso horário, sem dependências externas.
 *
 * Regra do projeto: o banco guarda tudo em UTC (`DateTime` do Prisma).
 * A regra de negócio (horário de funcionamento, turno do barbeiro) é
 * expressa em *minutos desde a meia-noite no fuso da barbearia*.
 * Estas funções fazem a ponte entre os dois mundos usando `Intl`, que já
 * conhece o histórico de horário de verão — não reimplementamos offsets.
 */

/** Data local no formato YYYY-MM-DD. */
export type LocalDate = string;

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let fmt = partsFormatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    partsFormatterCache.set(timeZone, fmt);
  }
  return fmt;
}

type Wall = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function wallClock(instant: Date, timeZone: string): Wall {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type);
    return found ? Number(found.value) : 0;
  };
  // `hour12: false` pode devolver 24 para meia-noite em alguns runtimes.
  const hour = get("hour") % 24;
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour,
    minute: get("minute"),
    second: get("second"),
  };
}

/** Offset do fuso, em minutos, no instante dado (positivo a leste de UTC). */
function offsetMinutes(instant: Date, timeZone: string): number {
  const w = wallClock(instant, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return (asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000;
}

/** "2026-08-26" no fuso da barbearia. */
export function toLocalDate(instant: Date, timeZone: string): LocalDate {
  const w = wallClock(instant, timeZone);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** Minutos desde a meia-noite local. */
export function toLocalMinutes(instant: Date, timeZone: string): number {
  const w = wallClock(instant, timeZone);
  return w.hour * 60 + w.minute;
}

/** Dia da semana local: 0 = domingo … 6 = sábado. */
export function localWeekday(date: LocalDate): number {
  const [y, m, d] = splitDate(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Converte (data local, minutos) para o instante UTC correspondente.
 *
 * Faz duas passagens porque o offset depende do próprio instante: a primeira
 * estimativa usa o offset do palpite inicial, a segunda corrige nas bordas de
 * horário de verão.
 */
export function fromLocal(date: LocalDate, minutes: number, timeZone: string): Date {
  const [y, m, d] = splitDate(date);
  const naive = Date.UTC(y, m - 1, d, 0, 0, 0) + minutes * 60000;
  const firstGuess = new Date(naive - guessOffset(new Date(naive), timeZone) * 60000);
  const refined = new Date(naive - offsetMinutes(firstGuess, timeZone) * 60000);
  return refined;
}

function guessOffset(instant: Date, timeZone: string): number {
  return offsetMinutes(instant, timeZone);
}

/** Soma dias a uma data local, sem passar por UTC. */
export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = splitDate(date);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

/** Diferença em dias entre duas datas locais (b - a). */
export function diffDays(a: LocalDate, b: LocalDate): number {
  const [ay, am, ad] = splitDate(a);
  const [by, bm, bd] = splitDate(b);
  const ms = Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad);
  return Math.round(ms / 86400000);
}

/** 570 -> "09:30" */
export function minutesToHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${pad(h)}:${pad(m)}`;
}

/** "09:30" -> 570 */
export function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(":");
  return Number(h) * 60 + Number(m ?? 0);
}

function splitDate(date: LocalDate): [number, number, number] {
  const [y, m, d] = date.split("-");
  return [Number(y), Number(m), Number(d)];
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// --------------------------------------------------------------------------
// Intervalos
// --------------------------------------------------------------------------

export type MinuteRange = { start: number; end: number };

/** Dois intervalos meio-abertos [start, end) se sobrepõem? */
export function overlaps(a: MinuteRange, b: MinuteRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Subtrai `holes` de `base`, devolvendo os pedaços livres ordenados. */
export function subtractRanges(base: MinuteRange, holes: MinuteRange[]): MinuteRange[] {
  const sorted = [...holes]
    .filter((h) => overlaps(base, h))
    .sort((x, y) => x.start - y.start);

  const result: MinuteRange[] = [];
  let cursor = base.start;

  for (const hole of sorted) {
    if (hole.start > cursor) result.push({ start: cursor, end: Math.min(hole.start, base.end) });
    cursor = Math.max(cursor, hole.end);
    if (cursor >= base.end) break;
  }
  if (cursor < base.end) result.push({ start: cursor, end: base.end });

  return result.filter((r) => r.end > r.start);
}

/** Une intervalos que se tocam ou se sobrepõem. */
export function mergeRanges(ranges: MinuteRange[]): MinuteRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const out: MinuteRange[] = [];

  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      out.push({ ...range });
    }
  }
  return out;
}

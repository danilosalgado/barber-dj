/**
 * Motor de disponibilidade.
 *
 * Esta função é **pura**: não toca banco, relógio global nem rede. Tudo o que
 * ela precisa chega por parâmetro, inclusive o `now`. Isso é intencional —
 * é a regra mais cara de errar do produto (dois clientes na mesma cadeira),
 * então ela precisa ser testável de forma determinística.
 *
 * A camada que fala com o banco fica em `src/server/availability-service.ts`.
 */

import {
  type LocalDate,
  type MinuteRange,
  localWeekday,
  mergeRanges,
  minutesToHHMM,
  overlaps,
  subtractRanges,
  toLocalDate,
  toLocalMinutes,
} from "./time";

export type BusinessHourInput = {
  weekday: number;
  openMin: number;
  closeMin: number;
  lastEntryMin?: number | null;
  closed: boolean;
};

export type WorkingHourInput = {
  weekday: number;
  startMin: number;
  endMin: number;
  breakStartMin?: number | null;
  breakEndMin?: number | null;
  dayOff: boolean;
};

/** Ocupação já convertida para minutos locais do dia consultado. */
export type BusyInput = MinuteRange;

export type BarberAvailabilityInput = {
  barberId: string;
  workingHours: WorkingHourInput[];
  /** Agendamentos + bloqueios + férias, já recortados para o dia. */
  busy: BusyInput[];
};

export type AvailabilityQuery = {
  date: LocalDate;
  timezone: string;
  now: Date;
  /** Duração somada dos serviços escolhidos. */
  durationMin: number;
  /** Folga aplicada após o atendimento. */
  bufferMin?: number;
  /** Granularidade da grade (15 = 09:00, 09:15, 09:30…). */
  slotStepMin?: number;
  /** Antecedência mínima para reservar (evita reserva para daqui a 2 min). */
  minLeadTimeMinutes?: number;
  /** Janela máxima de agendamento, em dias. */
  maxAdvanceDays?: number;
  businessHours: BusinessHourInput[];
  barbers: BarberAvailabilityInput[];
  /** Bloqueios da unidade inteira (sem barbeiro específico). */
  locationBusy?: BusyInput[];
};

export type Slot = {
  /** "18:30" */
  time: string;
  /** Minutos desde a meia-noite local. */
  startMin: number;
  /** Profissionais livres neste horário — base para "Qualquer profissional". */
  barberIds: string[];
};

/**
 * Devolve apenas horários realmente reserváveis.
 *
 * Um horário entra na lista quando existe ao menos um profissional cujo turno
 * comporta `durationMin + bufferMin` inteiro, sem colidir com nada.
 */
export function getAvailableSlots(query: AvailabilityQuery): Slot[] {
  const {
    date,
    timezone,
    now,
    durationMin,
    bufferMin = 0,
    slotStepMin = 15,
    minLeadTimeMinutes = 0,
    maxAdvanceDays = 365,
    businessHours,
    barbers,
    locationBusy = [],
  } = query;

  if (durationMin <= 0) return [];

  // 1. A unidade abre nesse dia?
  const weekday = localWeekday(date);
  const hours = businessHours.find((h) => h.weekday === weekday);
  if (!hours || hours.closed || hours.closeMin <= hours.openMin) return [];

  // 2. A data está dentro da janela de agendamento?
  const today = toLocalDate(now, timezone);
  if (date < today) return [];
  const daysAhead = daysBetween(today, date);
  if (daysAhead > maxAdvanceDays) return [];

  // 3. Piso de horário: hoje respeita o relógio + antecedência mínima.
  const isToday = date === today;
  const earliestStart = isToday
    ? Math.max(hours.openMin, ceilTo(toLocalMinutes(now, timezone) + minLeadTimeMinutes, slotStepMin))
    : hours.openMin;

  // 4. Teto: o atendimento precisa terminar antes do fechamento, e começar
  //    até o "último horário de entrada" quando a unidade define um.
  const occupiedMin = durationMin + bufferMin;
  const lastEntry = hours.lastEntryMin ?? hours.closeMin;
  const latestStart = Math.min(lastEntry, hours.closeMin - occupiedMin);
  if (latestStart < earliestStart) return [];

  const locationHoles = mergeRanges(locationBusy);
  const slots = new Map<number, string[]>();

  for (const barber of barbers) {
    const shift = barber.workingHours.find((w) => w.weekday === weekday);
    if (!shift || shift.dayOff || shift.endMin <= shift.startMin) continue;

    // O turno do barbeiro nunca extrapola o funcionamento da unidade.
    const shiftWindow: MinuteRange = {
      start: Math.max(shift.startMin, hours.openMin),
      end: Math.min(shift.endMin, hours.closeMin),
    };
    if (shiftWindow.end <= shiftWindow.start) continue;

    const holes: MinuteRange[] = [...locationHoles, ...barber.busy];
    if (shift.breakStartMin != null && shift.breakEndMin != null) {
      holes.push({ start: shift.breakStartMin, end: shift.breakEndMin });
    }

    const freeBlocks = subtractRanges(shiftWindow, mergeRanges(holes));

    for (const block of freeBlocks) {
      // Alinha o início do bloco à grade para não gerar 09:07.
      let cursor = Math.max(ceilTo(block.start, slotStepMin), earliestStart);
      while (cursor + occupiedMin <= block.end && cursor <= latestStart) {
        const list = slots.get(cursor);
        if (list) list.push(barber.barberId);
        else slots.set(cursor, [barber.barberId]);
        cursor += slotStepMin;
      }
    }
  }

  return [...slots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([startMin, barberIds]) => ({
      startMin,
      time: minutesToHHMM(startMin),
      barberIds,
    }));
}

/**
 * Verificação final, executada no servidor dentro da transação de criação.
 * O frontend pode estar com a grade defasada — quem decide é esta função.
 */
export function isRangeFree(candidate: MinuteRange, busy: MinuteRange[]): boolean {
  return !busy.some((b) => overlaps(candidate, b));
}

function ceilTo(value: number, step: number): number {
  if (step <= 1) return value;
  return Math.ceil(value / step) * step;
}

function daysBetween(from: LocalDate, to: LocalDate): number {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

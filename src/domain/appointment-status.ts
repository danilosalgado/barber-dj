/**
 * Máquina de estados do agendamento.
 *
 * Transições inválidas são bloqueadas aqui, não na UI — o painel, a API
 * pública e as rotinas automáticas passam todas por esta tabela.
 */

import type { AppointmentStatus } from "@prisma/client";

const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "IN_PROGRESS", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["IN_PROGRESS", "CANCELLED", "NO_SHOW"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Estados em que o horário continua ocupando a agenda do barbeiro. */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_PROGRESS",
  "COMPLETED",
];

/** Estados finais — nada mais acontece com o agendamento. */
export const TERMINAL_STATUSES: AppointmentStatus[] = ["COMPLETED", "CANCELLED", "NO_SHOW"];

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  PENDING: "Aguardando",
  CONFIRMED: "Confirmado",
  CHECKED_IN: "Cliente chegou",
  IN_PROGRESS: "Em atendimento",
  COMPLETED: "Concluído",
  CANCELLED: "Cancelado",
  NO_SHOW: "Não compareceu",
};

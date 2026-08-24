import { describe, expect, it } from "vitest";

import {
  type AvailabilityQuery,
  getAvailableSlots,
  isRangeFree,
} from "@/domain/availability";
import {
  addDays,
  fromLocal,
  hhmmToMinutes,
  mergeRanges,
  minutesToHHMM,
  subtractRanges,
  toLocalDate,
  toLocalMinutes,
} from "@/domain/time";

const TZ = "America/Sao_Paulo";

/** Quarta-feira. Ancorar num dia fixo mantém os testes determinísticos. */
const WEDNESDAY = "2026-09-02";

/** 08:00 local — antes da abertura, então "hoje" não corta nenhum horário. */
const EARLY_MORNING = fromLocal(WEDNESDAY, 8 * 60, TZ);

function baseQuery(overrides: Partial<AvailabilityQuery> = {}): AvailabilityQuery {
  return {
    date: WEDNESDAY,
    timezone: TZ,
    now: EARLY_MORNING,
    durationMin: 40,
    bufferMin: 0,
    slotStepMin: 30,
    minLeadTimeMinutes: 0,
    businessHours: [
      { weekday: 3, openMin: 10 * 60, closeMin: 20 * 60, closed: false },
    ],
    barbers: [
      {
        barberId: "barber-a",
        workingHours: [{ weekday: 3, startMin: 10 * 60, endMin: 20 * 60, dayOff: false }],
        busy: [],
      },
    ],
    ...overrides,
  };
}

describe("getAvailableSlots", () => {
  it("gera a grade completa quando não há nada ocupado", () => {
    const slots = getAvailableSlots(baseQuery());

    expect(slots[0]?.time).toBe("10:00");
    // Último início possível: 19:20 não cai na grade de 30min, então 19:00.
    expect(slots.at(-1)?.time).toBe("19:00");
    expect(slots.every((s) => s.barberIds.includes("barber-a"))).toBe(true);
  });

  it("não oferece horário que ultrapassa o fechamento", () => {
    const slots = getAvailableSlots(baseQuery({ durationMin: 90 }));

    // Fecha 20:00, serviço de 90min => último início às 18:30.
    expect(slots.at(-1)?.time).toBe("18:30");
  });

  it("respeita o último horário de entrada da unidade", () => {
    const slots = getAvailableSlots(
      baseQuery({
        businessHours: [
          {
            weekday: 3,
            openMin: 10 * 60,
            closeMin: 20 * 60,
            lastEntryMin: 18 * 60,
            closed: false,
          },
        ],
      }),
    );

    expect(slots.at(-1)?.time).toBe("18:00");
  });

  it("devolve vazio quando a unidade está fechada no dia", () => {
    const slots = getAvailableSlots(
      baseQuery({
        businessHours: [{ weekday: 3, openMin: 0, closeMin: 0, closed: true }],
      }),
    );

    expect(slots).toEqual([]);
  });

  it("remove horários que colidem com um agendamento existente", () => {
    const slots = getAvailableSlots(
      baseQuery({
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            busy: [{ start: 14 * 60, end: 15 * 60 }], // 14:00–15:00 ocupado
          },
        ],
      }),
    );

    const times = slots.map((s) => s.time);

    // Um serviço de 40min iniciando 13:30 terminaria 14:10 — invade o bloco.
    expect(times).not.toContain("13:30");
    expect(times).not.toContain("14:00");
    expect(times).not.toContain("14:30");
    expect(times).toContain("13:00");
    expect(times).toContain("15:00");
  });

  it("nunca permite double booking: horário ocupado some da grade", () => {
    const busy = { start: hhmmToMinutes("16:00"), end: hhmmToMinutes("16:40") };

    const before = getAvailableSlots(baseQuery());
    const after = getAvailableSlots(
      baseQuery({
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            busy: [busy],
          },
        ],
      }),
    );

    expect(before.map((s) => s.time)).toContain("16:00");
    expect(after.map((s) => s.time)).not.toContain("16:00");
  });

  it("respeita o intervalo de almoço do profissional", () => {
    const slots = getAvailableSlots(
      baseQuery({
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [
              {
                weekday: 3,
                startMin: 600,
                endMin: 1200,
                breakStartMin: 13 * 60,
                breakEndMin: 14 * 60,
                dayOff: false,
              },
            ],
            busy: [],
          },
        ],
      }),
    );

    const times = slots.map((s) => s.time);
    expect(times).not.toContain("13:00");
    expect(times).not.toContain("12:30"); // terminaria 13:10
    expect(times).toContain("14:00");
  });

  it("ignora profissional de folga", () => {
    const slots = getAvailableSlots(
      baseQuery({
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: true }],
            busy: [],
          },
        ],
      }),
    );

    expect(slots).toEqual([]);
  });

  it("agrupa profissionais livres no mesmo horário (modo 'qualquer profissional')", () => {
    const slots = getAvailableSlots(
      baseQuery({
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            busy: [{ start: 10 * 60, end: 11 * 60 }],
          },
          {
            barberId: "barber-b",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            busy: [],
          },
        ],
      }),
    );

    const tenAm = slots.find((s) => s.time === "10:00");
    const noon = slots.find((s) => s.time === "12:00");

    expect(tenAm?.barberIds).toEqual(["barber-b"]);
    expect(noon?.barberIds.sort()).toEqual(["barber-a", "barber-b"]);
  });

  it("bloqueia a agenda inteira com bloqueio de unidade", () => {
    const slots = getAvailableSlots(
      baseQuery({
        locationBusy: [{ start: 10 * 60, end: 20 * 60 }],
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            busy: [],
          },
          {
            barberId: "barber-b",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            busy: [],
          },
        ],
      }),
    );

    expect(slots).toEqual([]);
  });

  it("aplica o buffer após o serviço", () => {
    const withoutBuffer = getAvailableSlots(baseQuery({ durationMin: 40, bufferMin: 0 }));
    const withBuffer = getAvailableSlots(baseQuery({ durationMin: 40, bufferMin: 30 }));

    // Buffer come o fim do expediente: o último início recua.
    expect(withBuffer.length).toBeLessThan(withoutBuffer.length);
    expect(withBuffer.at(-1)!.startMin).toBeLessThan(withoutBuffer.at(-1)!.startMin);
  });

  it("não oferece horário já passado no dia de hoje", () => {
    const slots = getAvailableSlots(
      baseQuery({ now: fromLocal(WEDNESDAY, 15 * 60, TZ) }), // são 15:00
    );

    expect(slots.every((s) => s.startMin >= 15 * 60)).toBe(true);
    expect(slots.map((s) => s.time)).not.toContain("10:00");
  });

  it("aplica antecedência mínima de reserva", () => {
    const slots = getAvailableSlots(
      baseQuery({
        now: fromLocal(WEDNESDAY, 15 * 60, TZ),
        minLeadTimeMinutes: 60,
      }),
    );

    expect(slots[0]?.time).toBe("16:00");
  });

  it("rejeita datas passadas", () => {
    const slots = getAvailableSlots(
      baseQuery({ now: fromLocal(addDays(WEDNESDAY, 3), 10 * 60, TZ) }),
    );

    expect(slots).toEqual([]);
  });

  it("respeita a janela máxima de antecedência", () => {
    const slots = getAvailableSlots(
      baseQuery({
        now: fromLocal(addDays(WEDNESDAY, -90), 8 * 60, TZ),
        maxAdvanceDays: 30,
      }),
    );

    expect(slots).toEqual([]);
  });

  it("devolve vazio quando não há profissional habilitado", () => {
    expect(getAvailableSlots(baseQuery({ barbers: [] }))).toEqual([]);
  });

  it("alinha os horários à granularidade configurada", () => {
    const slots = getAvailableSlots(
      baseQuery({
        slotStepMin: 15,
        barbers: [
          {
            barberId: "barber-a",
            workingHours: [{ weekday: 3, startMin: 600, endMin: 1200, dayOff: false }],
            // Termina 11:07: o próximo horário deve ser 11:15, não 11:07.
            busy: [{ start: 10 * 60, end: 11 * 60 + 7 }],
          },
        ],
      }),
    );

    expect(slots[0]?.time).toBe("11:15");
    expect(slots.every((s) => s.startMin % 15 === 0)).toBe(true);
  });
});

describe("isRangeFree", () => {
  it("detecta sobreposição parcial", () => {
    expect(isRangeFree({ start: 600, end: 640 }, [{ start: 620, end: 700 }])).toBe(false);
  });

  it("permite intervalos encostados (fim == início)", () => {
    expect(isRangeFree({ start: 600, end: 640 }, [{ start: 640, end: 700 }])).toBe(true);
  });
});

describe("utilitários de tempo", () => {
  it("converte minutos para HH:MM e volta", () => {
    expect(minutesToHHMM(570)).toBe("09:30");
    expect(hhmmToMinutes("09:30")).toBe(570);
    expect(hhmmToMinutes(minutesToHHMM(1235))).toBe(1235);
  });

  it("faz o round-trip local -> UTC -> local", () => {
    const instant = fromLocal("2026-08-26", 18 * 60 + 30, TZ);
    expect(toLocalDate(instant, TZ)).toBe("2026-08-26");
    expect(toLocalMinutes(instant, TZ)).toBe(18 * 60 + 30);
  });

  it("soma dias atravessando a virada do mês", () => {
    expect(addDays("2026-08-31", 1)).toBe("2026-09-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("subtrai intervalos corretamente", () => {
    const free = subtractRanges({ start: 600, end: 1200 }, [{ start: 780, end: 840 }]);
    expect(free).toEqual([
      { start: 600, end: 780 },
      { start: 840, end: 1200 },
    ]);
  });

  it("une intervalos sobrepostos", () => {
    expect(
      mergeRanges([
        { start: 600, end: 700 },
        { start: 650, end: 800 },
        { start: 900, end: 950 },
      ]),
    ).toEqual([
      { start: 600, end: 800 },
      { start: 900, end: 950 },
    ]);
  });
});

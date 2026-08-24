"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { maskPhoneInput } from "@/domain/phone";
import { formatBRL, formatDuration } from "@/domain/pricing";
import { SlotSkeleton, Stars } from "./ui";

/**
 * Fluxo público de agendamento.
 *
 * Decisão central do produto: **não existe cadastro**. O cliente atravessa
 * unidade → serviço → profissional → horário sem digitar um único dado
 * pessoal. Nome e WhatsApp só aparecem no último passo, quando ele já
 * investiu escolhas e sabe exatamente o que está confirmando.
 *
 * O efeito prático é que a barbearia deixa de perder o cliente na tela de
 * "crie sua conta", que é onde a maioria dos agendamentos online morre.
 */

export type BookingLocation = {
  id: string;
  name: string;
  headline: string | null;
  addressLine: string;
  district: string | null;
  city: string;
  phone: string | null;
  photoUrl: string | null;
  hoursSummary: string;
};

export type BookingService = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  priceCents: number;
  durationMin: number;
  featured: boolean;
};

export type BookingBarber = {
  id: string;
  name: string;
  nickname: string | null;
  bio: string | null;
  specialties: string[];
  photoUrl: string | null;
  ratingAvg: number;
  ratingCount: number;
  servedCount: number;
  locationId: string;
  serviceIds: string[];
};

type Props = {
  organizationId: string;
  organizationName: string;
  locations: BookingLocation[];
  services: BookingService[];
  barbers: BookingBarber[];
  cancelFreeUntilHours: number;
};

type Slot = { time: string; startMin: number; barberIds: string[] };
type DaySlots = { date: string; slots: Slot[] };

type Step = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: Record<Step, string> = {
  1: "Unidade",
  2: "Serviço",
  3: "Profissional",
  4: "Horário",
  5: "Confirmação",
};

export function BookingFlow(props: Props) {
  const singleLocation = props.locations.length === 1;

  const [step, setStep] = useState<Step>(singleLocation ? 2 : 1);
  const [locationId, setLocationId] = useState<string | null>(
    singleLocation ? (props.locations[0]?.id ?? null) : null,
  );
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [barberId, setBarberId] = useState<string | null>(null); // null = qualquer
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);

  const [days, setDays] = useState<DaySlots[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    code: string;
    manageUrl: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    note: "",
    marketingOptIn: true,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const selectedServices = useMemo(
    () => serviceIds.map((id) => props.services.find((s) => s.id === id)).filter(Boolean) as BookingService[],
    [serviceIds, props.services],
  );

  const totalCents = selectedServices.reduce((sum, s) => sum + s.priceCents, 0);
  const totalDuration = selectedServices.reduce((sum, s) => sum + s.durationMin, 0);

  const location = props.locations.find((l) => l.id === locationId) ?? null;
  const barber = props.barbers.find((b) => b.id === barberId) ?? null;

  /** Profissionais da unidade habilitados em TODOS os serviços escolhidos. */
  const eligibleBarbers = useMemo(
    () =>
      props.barbers.filter(
        (b) =>
          b.locationId === locationId &&
          serviceIds.every((id) => b.serviceIds.includes(id)),
      ),
    [props.barbers, locationId, serviceIds],
  );

  // ---- Carrega a grade de horários -------------------------------------

  const loadSlots = useCallback(
    async (startDate: string) => {
      if (!locationId || serviceIds.length === 0) return;

      setLoadingSlots(true);
      setSlotError(null);

      try {
        const params = new URLSearchParams({
          organizationId: props.organizationId,
          locationId,
          startDate,
          days: "7",
        });
        for (const id of serviceIds) params.append("serviceId", id);
        if (barberId) params.set("barberId", barberId);

        const response = await fetch(`/api/availability?${params}`, { cache: "no-store" });
        if (!response.ok) throw new Error("falha ao carregar horários");

        const data = (await response.json()) as { days: DaySlots[] };
        setDays(data.days);

        // Abre automaticamente no primeiro dia que realmente tem vaga —
        // ninguém deve precisar clicar em quatro abas vazias.
        const firstWithSlots = data.days.find((d) => d.slots.length > 0);
        setDate((current) => current ?? firstWithSlots?.date ?? data.days[0]?.date ?? null);
      } catch {
        setSlotError("Não conseguimos carregar os horários. Tente novamente.");
      } finally {
        setLoadingSlots(false);
      }
    },
    [locationId, serviceIds, barberId, props.organizationId],
  );

  useEffect(() => {
    if (step !== 4) return;
    const today = new Date().toISOString().slice(0, 10);
    void loadSlots(today);
  }, [step, loadSlots]);

  // Trocar de profissional invalida o horário já escolhido.
  useEffect(() => {
    setTime(null);
  }, [barberId]);

  // ---- Ações ------------------------------------------------------------

  function toggleService(id: string) {
    setServiceIds((current) => {
      const next = current.includes(id) ? current.filter((s) => s !== id) : [...current, id];
      setTime(null);
      setDate(null);
      // Se o profissional escolhido não faz o novo serviço, volta para "qualquer".
      if (barberId) {
        const stillValid = props.barbers.find(
          (b) => b.id === barberId && next.every((sid) => b.serviceIds.includes(sid)),
        );
        if (!stillValid) setBarberId(null);
      }
      return next;
    });
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    if (form.name.trim().length < 2) errors.name = "Informe seu nome";
    if (form.phone.replace(/\D/g, "").length < 10) errors.phone = "WhatsApp com DDD";
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) {
      errors.email = "E-mail inválido";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function submit() {
    if (!validateForm() || !locationId || !date || !time) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: props.organizationId,
          locationId,
          serviceIds,
          barberId,
          date,
          time,
          client: {
            name: form.name,
            phone: form.phone,
            email: form.email || undefined,
            note: form.note || undefined,
            marketingOptIn: form.marketingOptIn,
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setSubmitError(data?.error?.message ?? "Não foi possível confirmar.");
        // Horário tomado por outra pessoa: devolve o cliente para a grade
        // já atualizada, em vez de deixá-lo tentando confirmar no vazio.
        if (data?.error?.code === "BOOKING_SLOT_UNAVAILABLE") {
          setTime(null);
          setStep(4);
          void loadSlots(date);
        }
        return;
      }

      setConfirmation({ code: data.code, manageUrl: data.manageUrl });
    } catch {
      setSubmitError("Falha de conexão. Verifique sua internet e tente de novo.");
    } finally {
      setSubmitting(false);
    }
  }

  // ---- Tela final -------------------------------------------------------

  if (confirmation && location) {
    return (
      <ConfirmationScreen
        code={confirmation.code}
        manageUrl={confirmation.manageUrl}
        location={location}
        barberName={barber?.name ?? "Profissional definido pela casa"}
        serviceNames={selectedServices.map((s) => s.name)}
        date={date!}
        time={time!}
        totalCents={totalCents}
      />
    );
  }

  const canAdvance =
    (step === 1 && Boolean(locationId)) ||
    (step === 2 && serviceIds.length > 0) ||
    step === 3 ||
    (step === 4 && Boolean(date && time));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-32 pt-6 sm:pb-16">
      <Stepper current={step} skipLocation={singleLocation} />

      <div key={step} className="animate-rise mt-8">
        {step === 1 && (
          <StepLocations
            locations={props.locations}
            selectedId={locationId}
            onSelect={(id) => {
              setLocationId(id);
              setBarberId(null);
              setStep(2);
            }}
          />
        )}

        {step === 2 && (
          <StepServices
            services={props.services}
            selectedIds={serviceIds}
            onToggle={toggleService}
          />
        )}

        {step === 3 && (
          <StepBarbers
            barbers={eligibleBarbers}
            selectedId={barberId}
            onSelect={(id) => {
              setBarberId(id);
              setStep(4);
            }}
          />
        )}

        {step === 4 && (
          <StepSchedule
            days={days}
            loading={loadingSlots}
            error={slotError}
            selectedDate={date}
            selectedTime={time}
            onPickDate={(d) => {
              setDate(d);
              setTime(null);
            }}
            onPickTime={setTime}
            onRetry={() => void loadSlots(new Date().toISOString().slice(0, 10))}
          />
        )}

        {step === 5 && location && (
          <StepConfirm
            location={location}
            barberName={barber?.name ?? null}
            services={selectedServices}
            date={date!}
            time={time!}
            totalCents={totalCents}
            totalDuration={totalDuration}
            cancelFreeUntilHours={props.cancelFreeUntilHours}
            form={form}
            fieldErrors={fieldErrors}
            error={submitError}
            submitting={submitting}
            onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
            onSubmit={() => void submit()}
          />
        )}
      </div>

      {/* Barra fixa: no celular o polegar fica embaixo, o botão também. */}
      {step < 5 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-bone-50/10 bg-ink-950/95 px-4 py-3 backdrop-blur sm:static sm:mt-10 sm:border-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <div className="min-w-0">
              {selectedServices.length > 0 ? (
                <>
                  <p className="truncate text-xs text-bone-400">
                    {selectedServices.map((s) => s.name).join(" + ")}
                  </p>
                  <p className="display text-lg text-brass-400">
                    {formatBRL(totalCents)}
                    <span className="ml-2 text-xs text-bone-600">
                      {formatDuration(totalDuration)}
                    </span>
                  </p>
                </>
              ) : (
                <p className="text-xs text-bone-600">Escolha para começar</p>
              )}
            </div>

            <div className="flex shrink-0 gap-2">
              {step > (singleLocation ? 2 : 1) && (
                <button
                  type="button"
                  className="btn btn-ghost !px-4"
                  onClick={() => setStep((s) => (s - 1) as Step)}
                >
                  Voltar
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canAdvance}
                onClick={() => setStep((s) => (s + 1) as Step)}
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Passos
// ---------------------------------------------------------------------------

function Stepper({ current, skipLocation }: { current: Step; skipLocation: boolean }) {
  const steps: Step[] = skipLocation ? [2, 3, 4, 5] : [1, 2, 3, 4, 5];

  return (
    <ol className="flex items-center gap-2 text-[11px] tracking-wider">
      {steps.map((s, index) => {
        const done = s < current;
        const active = s === current;
        return (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] ${
                active
                  ? "border-brass-500 bg-brass-500 text-ink-950"
                  : done
                    ? "border-brass-500/50 text-brass-400"
                    : "border-bone-50/20 text-bone-600"
              }`}
            >
              {done ? "✓" : index + 1}
            </span>
            <span
              className={`hidden truncate uppercase sm:block ${
                active ? "text-bone-50" : "text-bone-600"
              }`}
            >
              {STEP_LABELS[s]}
            </span>
            {index < steps.length - 1 && <span className="h-px flex-1 bg-bone-50/10" />}
          </li>
        );
      })}
    </ol>
  );
}

function StepHeading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-5">
      <h2 className="display text-2xl text-bone-50 sm:text-3xl">{title}</h2>
      {hint ? <p className="mt-1 text-sm text-bone-400">{hint}</p> : null}
    </div>
  );
}

function StepLocations({
  locations,
  selectedId,
  onSelect,
}: {
  locations: BookingLocation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div>
      <StepHeading title="Onde você quer ser atendido?" />
      <div className="grid gap-3">
        {locations.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelect(l.id)}
            className={`card card-interactive p-5 text-left ${
              selectedId === l.id ? "card-selected" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                {l.headline ? <p className="eyebrow">{l.headline}</p> : null}
                <p className="display mt-1 text-xl text-bone-50">{l.name}</p>
                <p className="mt-2 text-sm text-bone-400">
                  {l.addressLine}
                  {l.district ? ` — ${l.district}` : ""}
                </p>
                <p className="mt-1 text-xs text-bone-600">{l.hoursSummary}</p>
              </div>
              <span aria-hidden className="text-brass-500">
                →
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function StepServices({
  services,
  selectedIds,
  onToggle,
}: {
  services: BookingService[];
  selectedIds: string[];
  onToggle: (id: string) => void;
}) {
  const featured = services.filter((s) => s.featured);
  const rest = services.filter((s) => !s.featured);

  return (
    <div>
      <StepHeading
        title="O que vamos fazer hoje?"
        hint="Pode escolher mais de um. A duração é somada automaticamente."
      />

      {featured.length > 0 && (
        <>
          <p className="eyebrow mb-3">Mais agendados</p>
          <div className="mb-8 grid gap-3">
            {featured.map((s) => (
              <ServiceCard
                key={s.id}
                service={s}
                selected={selectedIds.includes(s.id)}
                onToggle={onToggle}
              />
            ))}
          </div>
        </>
      )}

      <p className="eyebrow mb-3">Todos os serviços</p>
      <div className="grid gap-3">
        {rest.map((s) => (
          <ServiceCard
            key={s.id}
            service={s}
            selected={selectedIds.includes(s.id)}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

function ServiceCard({
  service,
  selected,
  onToggle,
}: {
  service: BookingService;
  selected: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onToggle(service.id)}
      className={`card card-interactive flex items-center justify-between gap-4 p-4 text-left ${
        selected ? "card-selected" : ""
      }`}
    >
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-bone-50">{service.name}</p>
        {service.description ? (
          <p className="mt-0.5 line-clamp-2 text-xs text-bone-400">{service.description}</p>
        ) : null}
        <p className="mt-1 text-xs text-bone-600">{formatDuration(service.durationMin)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="display text-lg text-brass-400">{formatBRL(service.priceCents)}</span>
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-[3px] border text-[11px] ${
            selected ? "border-brass-500 bg-brass-500 text-ink-950" : "border-bone-50/25"
          }`}
        >
          {selected ? "✓" : ""}
        </span>
      </div>
    </button>
  );
}

function StepBarbers({
  barbers,
  selectedId,
  onSelect,
}: {
  barbers: BookingBarber[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div>
      <StepHeading title="Com quem?" hint="Sem preferência? A casa encontra o horário mais cedo." />

      <button
        type="button"
        onClick={() => onSelect(null)}
        className={`card card-interactive mb-6 flex w-full items-center justify-between p-5 text-left ${
          selectedId === null ? "card-selected" : ""
        }`}
      >
        <div>
          <p className="display text-lg text-bone-50">Qualquer profissional</p>
          <p className="mt-1 text-xs text-bone-400">Mostra o horário livre mais próximo</p>
        </div>
        <span aria-hidden className="text-brass-500">
          →
        </span>
      </button>

      <p className="eyebrow mb-3">Nossa equipe</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {barbers.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onSelect(b.id)}
            className={`card card-interactive p-4 text-left ${
              selectedId === b.id ? "card-selected" : ""
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="display flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-brass-500/40 text-brass-400">
                {b.name.charAt(0)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium text-bone-50">{b.name}</p>
                <div className="mt-0.5 flex items-center gap-2">
                  <Stars value={b.ratingAvg} />
                  <span className="text-[11px] text-bone-600">
                    {b.ratingAvg.toFixed(1)} · {b.servedCount} atendimentos
                  </span>
                </div>
              </div>
            </div>
            {b.specialties.length > 0 && (
              <p className="mt-3 text-xs text-bone-400">{b.specialties.join(" · ")}</p>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepSchedule({
  days,
  loading,
  error,
  selectedDate,
  selectedTime,
  onPickDate,
  onPickTime,
  onRetry,
}: {
  days: DaySlots[];
  loading: boolean;
  error: string | null;
  selectedDate: string | null;
  selectedTime: string | null;
  onPickDate: (date: string) => void;
  onPickTime: (time: string) => void;
  onRetry: () => void;
}) {
  const current = days.find((d) => d.date === selectedDate);

  return (
    <div>
      <StepHeading title="Quando fica bom?" />

      <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-2">
        {days.map((d) => {
          const active = d.date === selectedDate;
          const empty = d.slots.length === 0;
          return (
            <button
              key={d.date}
              type="button"
              disabled={empty}
              onClick={() => onPickDate(d.date)}
              className={`flex min-w-[76px] shrink-0 flex-col items-center gap-0.5 rounded-[4px] border px-3 py-2.5 transition ${
                active
                  ? "border-brass-500 bg-brass-500 text-ink-950"
                  : empty
                    ? "border-bone-50/8 text-bone-600 opacity-40"
                    : "border-bone-50/12 text-bone-200 hover:border-brass-500/50"
              }`}
            >
              <span className="text-[10px] uppercase tracking-wider">{dayLabel(d.date)}</span>
              <span className="text-base font-medium tabular-nums">{d.date.slice(8, 10)}</span>
            </button>
          );
        })}
      </div>

      {loading && <SlotSkeleton />}

      {!loading && error && (
        <div className="card p-6 text-center">
          <p className="text-sm text-bone-400">{error}</p>
          <button type="button" className="btn btn-ghost mt-4" onClick={onRetry}>
            Tentar de novo
          </button>
        </div>
      )}

      {!loading && !error && current && current.slots.length === 0 && (
        <div className="card p-8 text-center">
          <p className="display text-lg text-bone-50">Sem horários neste dia</p>
          <p className="mt-2 text-sm text-bone-400">
            Escolha outra data acima — as com vaga estão destacadas.
          </p>
        </div>
      )}

      {!loading && !error && current && current.slots.length > 0 && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {current.slots.map((slot) => (
              <button
                key={slot.time}
                type="button"
                onClick={() => onPickTime(slot.time)}
                className={`slot ${selectedTime === slot.time ? "slot-selected" : ""}`}
              >
                {slot.time}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-bone-600">
            {current.slots.length} horários livres · duração já considerada
          </p>
        </>
      )}
    </div>
  );
}

function StepConfirm({
  location,
  barberName,
  services,
  date,
  time,
  totalCents,
  totalDuration,
  cancelFreeUntilHours,
  form,
  fieldErrors,
  error,
  submitting,
  onChange,
  onSubmit,
}: {
  location: BookingLocation;
  barberName: string | null;
  services: BookingService[];
  date: string;
  time: string;
  totalCents: number;
  totalDuration: number;
  cancelFreeUntilHours: number;
  form: { name: string; phone: string; email: string; note: string; marketingOptIn: boolean };
  fieldErrors: Record<string, string>;
  error: string | null;
  submitting: boolean;
  onChange: (patch: Partial<typeof form>) => void;
  onSubmit: () => void;
}) {
  return (
    <div>
      <StepHeading title="Confirme seu horário" hint="Falta só dizer quem é você." />

      <div className="card mb-6 divide-y divide-bone-50/8">
        <SummaryRow label="Unidade" value={location.name} detail={location.addressLine} />
        <SummaryRow label="Serviço" value={services.map((s) => s.name).join(" + ")} />
        <SummaryRow label="Profissional" value={barberName ?? "Qualquer profissional"} />
        <SummaryRow
          label="Data"
          value={`${formatLongDate(date)} · ${time}`}
          detail={formatDuration(totalDuration)}
        />
        <div className="flex items-center justify-between px-5 py-4">
          <span className="eyebrow">Total</span>
          <span className="display text-2xl text-brass-400">{formatBRL(totalCents)}</span>
        </div>
      </div>

      <div className="grid gap-3">
        <Field
          label="Nome"
          value={form.name}
          error={fieldErrors.name}
          autoComplete="name"
          onChange={(v) => onChange({ name: v })}
          placeholder="Como podemos te chamar"
        />
        <Field
          label="WhatsApp"
          value={form.phone}
          error={fieldErrors.phone}
          inputMode="tel"
          autoComplete="tel"
          onChange={(v) => onChange({ phone: maskPhoneInput(v) })}
          placeholder="(11) 90000-0000"
          hint="É por aqui que enviamos a confirmação e o lembrete."
        />
        <Field
          label="E-mail (opcional)"
          value={form.email}
          error={fieldErrors.email}
          inputMode="email"
          autoComplete="email"
          onChange={(v) => onChange({ email: v })}
          placeholder="voce@email.com"
        />
        <Field
          label="Observação (opcional)"
          value={form.note}
          onChange={(v) => onChange({ note: v })}
          placeholder="Alguma preferência de corte?"
        />
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm text-bone-400">
        <input
          type="checkbox"
          checked={form.marketingOptIn}
          onChange={(e) => onChange({ marketingOptIn: e.target.checked })}
          className="mt-0.5 h-4 w-4 accent-[#B89B5E]"
        />
        <span>
          Aceito receber lembretes e comunicações no WhatsApp. Você pode cancelar quando quiser.
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-5 rounded-[4px] border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      <button
        type="button"
        className="btn btn-primary mt-6 w-full"
        disabled={submitting}
        onClick={onSubmit}
      >
        {submitting ? "Reservando…" : "Confirmar agendamento"}
      </button>

      <p className="mt-4 text-center text-xs leading-relaxed text-bone-600">
        Sem cadastro e sem senha. Cancelamento gratuito até {cancelFreeUntilHours}h antes.
      </p>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 py-3.5">
      <span className="eyebrow shrink-0 pt-0.5">{label}</span>
      <div className="text-right">
        <p className="text-sm text-bone-50">{value}</p>
        {detail ? <p className="mt-0.5 text-xs text-bone-600">{detail}</p> : null}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  hint,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  inputMode?: "tel" | "email" | "text";
  autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs tracking-wide text-bone-400">{label}</span>
      <input
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        className={`field ${error ? "field-error" : ""}`}
      />
      {error ? (
        <span className="mt-1 block text-xs text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-bone-600">{hint}</span>
      ) : null}
    </label>
  );
}

function ConfirmationScreen({
  code,
  manageUrl,
  location,
  barberName,
  serviceNames,
  date,
  time,
  totalCents,
}: {
  code: string;
  manageUrl: string;
  location: BookingLocation;
  barberName: string;
  serviceNames: string[];
  date: string;
  time: string;
  totalCents: number;
}) {
  const mapsUrl = `https://maps.google.com/?q=${encodeURIComponent(
    `${location.addressLine} ${location.city}`,
  )}`;

  return (
    <div className="animate-rise mx-auto max-w-lg px-4 py-16 text-center">
      <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full border border-brass-500 text-2xl text-brass-500">
        ✓
      </div>

      <p className="eyebrow">Horário confirmado</p>
      <h1 className="display mt-3 text-3xl text-bone-50">Está reservado.</h1>
      <p className="mt-2 text-sm text-bone-400">
        Enviamos a confirmação no seu WhatsApp. Código <strong className="text-brass-400">{code}</strong>.
      </p>

      <div className="card mt-8 divide-y divide-bone-50/8 text-left">
        <SummaryRow label="Serviço" value={serviceNames.join(" + ")} />
        <SummaryRow label="Profissional" value={barberName} />
        <SummaryRow label="Quando" value={`${formatLongDate(date)} · ${time}`} />
        <SummaryRow label="Onde" value={location.name} detail={location.addressLine} />
        <SummaryRow label="Total" value={formatBRL(totalCents)} />
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <a className="btn btn-primary" href={manageUrl}>
          Ver meu agendamento
        </a>
        <a className="btn btn-ghost" href={mapsUrl} target="_blank" rel="noreferrer">
          Traçar rota
        </a>
      </div>

      <p className="mt-6 text-xs text-bone-600">
        Guarde este link — é por ele que você remarca ou cancela, sem senha.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function dayLabel(date: string): string {
  const today = new Date().toISOString().slice(0, 10);
  if (date === today) return "Hoje";

  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date === tomorrow.toISOString().slice(0, 10)) return "Amanhã";

  const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  return weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
}

function formatLongDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const months = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
  ];
  return `${d} de ${months[m - 1]} de ${y}`;
}

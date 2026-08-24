"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { formatBRL } from "@/domain/pricing";
import { StatusBadge } from "./ui";

/** Tela "meu agendamento": ver, cancelar, traçar rota. Nenhuma senha envolvida. */
export function ManageBooking(props: {
  token: string;
  status: string;
  statusLabel: string;
  code: string;
  clientName: string;
  visitsCount: number;
  totalSpentCents: number;
  serviceNames: string[];
  barberName: string;
  locationName: string;
  addressLine: string;
  date: string;
  time: string;
  totalCents: number;
  shopSlug: string;
  shopName: string;
  whatsapp: string | null;
  cancelFreeUntilHours: number;
  startsAtIso: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isActive = ["PENDING", "CONFIRMED", "CHECKED_IN"].includes(props.status);
  const hoursUntil = (new Date(props.startsAtIso).getTime() - Date.now()) / 3_600_000;
  const canCancelFree = hoursUntil >= props.cancelFreeUntilHours;

  async function cancel() {
    setWorking(true);
    setError(null);
    try {
      const response = await fetch(`/api/appointments/${props.token}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message ?? "Não foi possível cancelar.");
        return;
      }
      setConfirming(false);
      router.refresh();
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setWorking(false);
    }
  }

  const mapsUrl = `https://maps.google.com/?q=${encodeURIComponent(props.addressLine)}`;

  return (
    <main className="mx-auto min-h-dvh max-w-lg px-4 py-12">
      <p className="eyebrow">{props.shopName}</p>
      <h1 className="display mt-3 text-3xl">Olá, {props.clientName.split(" ")[0]}.</h1>

      <div className="mt-8 card p-6">
        <div className="flex items-center justify-between">
          <span className="eyebrow">Seu horário</span>
          <StatusBadge status={props.status} label={props.statusLabel} />
        </div>

        <p className="display mt-4 text-2xl text-bone-50">{props.serviceNames.join(" + ")}</p>
        <p className="mt-1 text-sm text-bone-400">
          {formatDate(props.date)} às {props.time} · com {props.barberName}
        </p>

        <div className="hairline my-5" />

        <dl className="grid gap-2 text-sm">
          <Row label="Unidade" value={props.locationName} />
          <Row label="Endereço" value={props.addressLine} />
          <Row label="Total" value={formatBRL(props.totalCents)} />
          <Row label="Código" value={props.code} />
        </dl>
      </div>

      {isActive && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <a className="btn btn-ghost" href={mapsUrl} target="_blank" rel="noreferrer">
            Traçar rota
          </a>
          {props.whatsapp ? (
            <a
              className="btn btn-ghost"
              href={`https://wa.me/${props.whatsapp}`}
              target="_blank"
              rel="noreferrer"
            >
              Falar com a unidade
            </a>
          ) : null}
        </div>
      )}

      {isActive && (
        <div className="mt-8">
          {!confirming ? (
            <button
              type="button"
              className="w-full text-xs text-bone-600 underline underline-offset-4 hover:text-danger"
              onClick={() => setConfirming(true)}
            >
              Cancelar agendamento
            </button>
          ) : (
            <div className="card border-danger/30 p-5">
              <p className="text-sm text-bone-50">Cancelar este horário?</p>
              <p className="mt-1 text-xs text-bone-400">
                {canCancelFree
                  ? "Ainda dentro do prazo de cancelamento gratuito."
                  : `O prazo gratuito era de ${props.cancelFreeUntilHours}h antes. Fale com a unidade.`}
              </p>
              {error ? <p className="mt-3 text-xs text-danger">{error}</p> : null}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  className="btn btn-ghost flex-1 !py-2.5"
                  onClick={() => setConfirming(false)}
                >
                  Manter
                </button>
                <button
                  type="button"
                  className="btn flex-1 !bg-[#b4472f] !py-2.5 !text-bone-50"
                  disabled={working}
                  onClick={() => void cancel()}
                >
                  {working ? "Cancelando…" : "Cancelar"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!isActive && (
        <div className="mt-6 text-center">
          <a href={`/${props.shopSlug}/agendar`} className="btn btn-primary">
            Agendar novo horário
          </a>
        </div>
      )}

      {props.visitsCount > 0 && (
        <div className="mt-10 hairline pt-6 text-center text-xs text-bone-600">
          {props.visitsCount} atendimentos · {formatBRL(props.totalSpentCents)} em histórico
        </div>
      )}
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-bone-600">{label}</dt>
      <dd className="text-right text-bone-200">{value}</dd>
    </div>
  );
}

function formatDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${d} de ${months[m - 1]} de ${y}`;
}

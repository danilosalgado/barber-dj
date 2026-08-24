import { EmptyState, StatusBadge } from "@/components/ui";
import { STATUS_LABEL } from "@/domain/appointment-status";
import { formatBRL } from "@/domain/pricing";
import { formatPhone } from "@/domain/phone";
import { minutesToHHMM, toLocalDate, toLocalMinutes } from "@/domain/time";
import { getAgenda, resolveOrganization } from "@/server/admin-queries";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ data?: string }> };

export default async function AgendaPage({ searchParams }: Props) {
  const org = await resolveOrganization();
  if (!org) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-16">
        <EmptyState
          title="Nada para mostrar"
          description="Rode `npm run db:seed` para carregar a barbearia de demonstração."
        />
      </main>
    );
  }

  const { data: dateParam } = await searchParams;
  const date = dateParam ?? toLocalDate(new Date(), org.timezone);
  const appointments = await getAgenda(org.id, org.timezone, date);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">Agenda</p>
      <h1 className="display mt-2 text-3xl">{date.split("-").reverse().join("/")}</h1>

      {appointments.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Nenhum agendamento neste dia"
            description="Os horários reservados pelo link público aparecem aqui automaticamente."
          />
        </div>
      ) : (
        <div className="card mt-8 divide-y divide-bone-50/8">
          {appointments.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <span className="display w-14 shrink-0 text-lg tabular-nums text-brass-400">
                {minutesToHHMM(toLocalMinutes(a.startsAt, org.timezone))}
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-bone-50">
                  {a.client.name}
                  <span className="ml-2 text-xs text-bone-600">
                    {formatPhone(a.client.phone)}
                  </span>
                </p>
                <p className="truncate text-xs text-bone-400">
                  {a.services.map((s) => s.nameSnapshot).join(" + ")} · {a.barber.name} ·{" "}
                  {a.location.name}
                </p>
              </div>

              <span className="text-sm text-bone-200">{formatBRL(a.totalCents)}</span>
              <StatusBadge status={a.status} label={STATUS_LABEL[a.status]} />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

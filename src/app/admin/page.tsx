import Link from "next/link";

import { EmptyState } from "@/components/ui";
import { formatBRL } from "@/domain/pricing";
import { getDashboard, getInsights, resolveOrganization } from "@/server/admin-queries";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const org = await resolveOrganization();

  if (!org) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-16">
        <EmptyState
          title="Nenhuma barbearia cadastrada"
          description="Rode `npm run db:seed` para carregar a barbearia de demonstração com unidades, equipe e agenda."
        />
      </main>
    );
  }

  const [data, insights] = await Promise.all([
    getDashboard(org.id, org.timezone),
    getInsights(org.id),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">{org.name}</p>
      <h1 className="display mt-2 text-3xl">Hoje</h1>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Faturamento hoje" value={formatBRL(data.revenueTodayCents)} />
        <Kpi label="Agendamentos" value={String(data.appointmentsToday)} hint={`${data.completedToday} concluídos`} />
        <Kpi label="Ticket médio" value={formatBRL(data.averageTicketCents)} />
        <Kpi label="Novos clientes" value={String(data.newClientsToday)} />
        <Kpi label="Faturamento do mês" value={formatBRL(data.revenueMonthCents)} />
        <Kpi label="Cancelamentos hoje" value={String(data.cancelledToday)} />
        <Kpi label="No-show hoje" value={String(data.noShowToday)} hint={`${data.noShowMonth} no mês`} />
        <Kpi label="Data" value={data.date.split("-").reverse().join("/")} />
      </div>

      {insights.length > 0 && (
        <section className="mt-10">
          <p className="eyebrow">Insights</p>
          <div className="mt-4 grid gap-3">
            {insights.map((insight) => (
              <div
                key={insight.text}
                className="card flex items-center justify-between gap-4 p-5"
              >
                <p className="text-sm text-bone-200">{insight.text}</p>
                {insight.cta && insight.href ? (
                  <Link href={insight.href} className="btn btn-ghost shrink-0 !py-2 !text-[11px]">
                    {insight.cta}
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <p className="eyebrow">Serviços mais vendidos no mês</p>
        <div className="card mt-4 divide-y divide-bone-50/8">
          {data.topServices.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-bone-600">
              Nenhum atendimento registrado ainda neste mês.
            </p>
          ) : (
            data.topServices.map((s) => (
              <div key={s.name} className="flex items-center justify-between px-5 py-3.5">
                <span className="text-sm text-bone-50">{s.name}</span>
                <span className="text-xs text-bone-400">
                  {s.count}× · {formatBRL(s.revenueCents)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </main>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-5">
      <p className="text-[11px] uppercase tracking-wider text-bone-600">{label}</p>
      <p className="display mt-2 text-2xl text-bone-50">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-bone-600">{hint}</p> : null}
    </div>
  );
}

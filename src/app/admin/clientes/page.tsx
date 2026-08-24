import { EmptyState } from "@/components/ui";
import { formatPhone } from "@/domain/phone";
import { formatBRL } from "@/domain/pricing";
import { prisma } from "@/lib/prisma";
import { resolveOrganization } from "@/server/admin-queries";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ filtro?: string }> };

export default async function ClientsPage({ searchParams }: Props) {
  const org = await resolveOrganization();
  if (!org) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-16">
        <EmptyState title="Nada aqui" description="Rode `npm run db:seed` primeiro." />
      </main>
    );
  }

  const { filtro } = await searchParams;
  const dormantSince = new Date();
  dormantSince.setDate(dormantSince.getDate() - 45);

  const clients = await prisma.client.findMany({
    where: {
      organizationId: org.id,
      ...(filtro === "inativos" ? { lastVisitAt: { lt: dormantSince } } : {}),
    },
    orderBy: [{ totalSpentCents: "desc" }],
    take: 100,
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">Clientes</p>
      <h1 className="display mt-2 text-3xl">
        {filtro === "inativos" ? "Sem voltar há 45 dias" : "Base de clientes"}
      </h1>

      {clients.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Você ainda não possui clientes"
            description="Cada agendamento pelo link público cria o cliente automaticamente — sem cadastro da parte dele."
          />
        </div>
      ) : (
        <div className="card mt-8 divide-y divide-bone-50/8">
          {clients.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-bone-50">{c.name}</p>
                <p className="text-xs text-bone-600">{formatPhone(c.phone)}</p>
              </div>
              <div className="text-right text-xs text-bone-400">
                <p>{c.visitsCount} visitas</p>
                <p className="text-bone-600">{formatBRL(c.totalSpentCents)}</p>
              </div>
              {c.tags.length > 0 && (
                <span className="rounded-[3px] border border-brass-500/30 px-2 py-0.5 text-[10px] uppercase tracking-wider text-brass-400">
                  {c.tags[0]}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

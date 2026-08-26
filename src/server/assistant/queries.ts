import { prisma } from "@/lib/prisma";

/**
 * Leituras dedicadas ao assistente de IA. Separadas de `admin-queries.ts`
 * (que serve as páginas do painel) porque o consumidor é diferente: aqui o
 * shape da resposta é ditado pelo que o modelo precisa entender, não pelo
 * que a UI precisa renderizar.
 *
 * Tudo somente-leitura, tudo escopado por `organizationId`.
 */

export async function searchClients(organizationId: string, query: string, limit: number) {
  const q = query.trim();
  const digits = q.replace(/\D/g, "");

  return prisma.client.findMany({
    where: {
      organizationId,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
      ],
    },
    orderBy: { lastVisitAt: "desc" },
    take: limit,
    select: {
      id: true,
      name: true,
      phone: true,
      visitsCount: true,
      totalSpentCents: true,
      lastVisitAt: true,
      tags: true,
    },
  });
}

export async function getClientDetail(
  organizationId: string,
  where: { clientId?: string; phone?: string },
) {
  const client = await prisma.client.findFirst({
    where: {
      organizationId,
      ...(where.clientId ? { id: where.clientId } : {}),
      ...(where.phone ? { phone: where.phone.replace(/\D/g, "") } : {}),
    },
  });
  if (!client) return null;

  const appointments = await prisma.appointment.findMany({
    where: { clientId: client.id },
    orderBy: { startsAt: "desc" },
    take: 10,
    include: {
      barber: { select: { name: true } },
      services: { select: { nameSnapshot: true }, orderBy: { position: "asc" } },
    },
  });

  return { client, appointments };
}

export async function getBarberRanking(organizationId: string, since: Date) {
  const rows = await prisma.appointment.groupBy({
    by: ["barberId"],
    where: { organizationId, status: "COMPLETED", startsAt: { gte: since } },
    _sum: { totalCents: true },
    _count: { _all: true },
    orderBy: { _sum: { totalCents: "desc" } },
    take: 20,
  });
  if (rows.length === 0) return [];

  const barbers = await prisma.barber.findMany({
    where: { id: { in: rows.map((r) => r.barberId) } },
    select: { id: true, name: true },
  });
  const nameById = new Map(barbers.map((b) => [b.id, b.name]));

  return rows.map((r) => ({
    barberId: r.barberId,
    name: nameById.get(r.barberId) ?? "—",
    appointments: r._count._all,
    revenueCents: r._sum.totalCents ?? 0,
  }));
}

export async function getDormantClients(organizationId: string, since: Date, limit: number) {
  return prisma.client.findMany({
    where: { organizationId, lastVisitAt: { lt: since }, marketingOptIn: true },
    orderBy: { lastVisitAt: "asc" },
    take: limit,
    select: {
      id: true,
      name: true,
      phone: true,
      lastVisitAt: true,
      visitsCount: true,
      totalSpentCents: true,
    },
  });
}

import { BLOCKING_STATUSES } from "@/domain/appointment-status";
import { addDays, fromLocal, toLocalDate } from "@/domain/time";
import { prisma } from "@/lib/prisma";

/**
 * Leituras do painel.
 *
 * Nesta fase o painel opera sobre a primeira organização do banco (modo
 * demonstração). Ao plugar autenticação, trocar `resolveOrganization` pela
 * organização da sessão — o restante das queries já é escopado por tenant.
 */
export async function resolveOrganization() {
  return prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

export async function getDashboard(organizationId: string, timezone: string) {
  const today = toLocalDate(new Date(), timezone);
  const dayStart = fromLocal(today, 0, timezone);
  const dayEnd = fromLocal(addDays(today, 1), 0, timezone);
  const monthStart = fromLocal(`${today.slice(0, 7)}-01`, 0, timezone);

  const [todayAppointments, paidToday, newClients, monthNoShow, monthRevenue, topServices] =
    await Promise.all([
      prisma.appointment.findMany({
        where: { organizationId, startsAt: { gte: dayStart, lt: dayEnd } },
        select: { id: true, status: true, totalCents: true },
      }),
      prisma.payment.aggregate({
        where: { organizationId, status: "PAID", paidAt: { gte: dayStart, lt: dayEnd } },
        _sum: { amountCents: true },
        _count: true,
      }),
      prisma.client.count({
        where: { organizationId, createdAt: { gte: dayStart, lt: dayEnd } },
      }),
      prisma.appointment.count({
        where: { organizationId, status: "NO_SHOW", startsAt: { gte: monthStart } },
      }),
      prisma.payment.aggregate({
        where: { organizationId, status: "PAID", paidAt: { gte: monthStart } },
        _sum: { amountCents: true },
      }),
      prisma.appointmentService.groupBy({
        by: ["nameSnapshot"],
        where: { appointment: { organizationId, startsAt: { gte: monthStart } } },
        _count: { _all: true },
        _sum: { priceCents: true },
        orderBy: { _count: { nameSnapshot: "desc" } },
        take: 5,
      }),
    ]);

  const revenueTodayCents = paidToday._sum.amountCents ?? 0;
  const completed = todayAppointments.filter((a) => a.status === "COMPLETED").length;

  return {
    date: today,
    revenueTodayCents,
    revenueMonthCents: monthRevenue._sum.amountCents ?? 0,
    appointmentsToday: todayAppointments.length,
    completedToday: completed,
    cancelledToday: todayAppointments.filter((a) => a.status === "CANCELLED").length,
    noShowToday: todayAppointments.filter((a) => a.status === "NO_SHOW").length,
    noShowMonth: monthNoShow,
    newClientsToday: newClients,
    averageTicketCents: paidToday._count > 0 ? Math.round(revenueTodayCents / paidToday._count) : 0,
    topServices: topServices.map((s) => ({
      name: s.nameSnapshot,
      count: s._count._all,
      revenueCents: s._sum.priceCents ?? 0,
    })),
  };
}

/** Insights acionáveis — número sozinho não faz o dono agir. */
export async function getInsights(organizationId: string) {
  const insights: { text: string; cta?: string; href?: string }[] = [];

  const staleSince = new Date();
  staleSince.setDate(staleSince.getDate() - 45);

  const dormant = await prisma.client.count({
    where: {
      organizationId,
      lastVisitAt: { lt: staleSince },
      marketingOptIn: true,
    },
  });
  if (dormant > 0) {
    insights.push({
      text: `${dormant} clientes não voltam há mais de 45 dias.`,
      cta: "Ver lista",
      href: "/admin/clientes?filtro=inativos",
    });
  }

  const upcoming = await prisma.appointment.count({
    where: {
      organizationId,
      status: { in: BLOCKING_STATUSES },
      startsAt: { gte: new Date() },
    },
  });
  insights.push({ text: `${upcoming} horários já reservados daqui para frente.` });

  return insights;
}

export async function getAgenda(organizationId: string, timezone: string, date: string) {
  const dayStart = fromLocal(date, 0, timezone);
  const dayEnd = fromLocal(addDays(date, 1), 0, timezone);

  return prisma.appointment.findMany({
    where: { organizationId, startsAt: { gte: dayStart, lt: dayEnd } },
    orderBy: { startsAt: "asc" },
    include: {
      client: { select: { name: true, phone: true, visitsCount: true } },
      barber: { select: { name: true } },
      location: { select: { name: true } },
      services: { orderBy: { position: "asc" }, select: { nameSnapshot: true } },
    },
  });
}

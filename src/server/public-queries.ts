import { prisma } from "@/lib/prisma";
import { minutesToHHMM } from "@/domain/time";
import type { BookingBarber, BookingLocation, BookingService } from "@/components/booking-flow";

/** Leituras da vitrine pública. Sem dados sensíveis, sem PII de clientes. */

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export async function getBookingData(slug: string) {
  const org = await prisma.organization.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      tagline: true,
      about: true,
      whatsapp: true,
      instagram: true,
      cancelFreeUntilHours: true,
    },
  });
  if (!org) return null;

  const [locations, services, barbers] = await Promise.all([
    prisma.location.findMany({
      where: { organizationId: org.id, active: true },
      orderBy: { sortOrder: "asc" },
      include: { businessHours: { orderBy: { weekday: "asc" } } },
    }),
    prisma.service.findMany({
      where: { organizationId: org.id, active: true },
      orderBy: [{ featured: "desc" }, { sortOrder: "asc" }],
    }),
    prisma.barber.findMany({
      where: { organizationId: org.id, active: true },
      orderBy: { sortOrder: "asc" },
      include: { services: { select: { serviceId: true } } },
    }),
  ]);

  const mappedLocations: BookingLocation[] = locations.map((l) => ({
    id: l.id,
    name: l.name,
    headline: l.headline,
    addressLine: l.addressLine,
    district: l.district,
    city: l.city,
    phone: l.phone,
    photoUrl: l.photoUrl,
    hoursSummary: summarizeHours(
      l.businessHours.map((h) => ({
        weekday: h.weekday,
        openMin: h.openMin,
        closeMin: h.closeMin,
        closed: h.closed,
      })),
    ),
  }));

  const mappedServices: BookingService[] = services.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    category: s.category,
    priceCents: s.priceCents,
    durationMin: s.durationMin,
    featured: s.featured,
  }));

  const mappedBarbers: BookingBarber[] = barbers.map((b) => ({
    id: b.id,
    name: b.name,
    nickname: b.nickname,
    bio: b.bio,
    specialties: b.specialties,
    photoUrl: b.photoUrl,
    ratingAvg: b.ratingAvg,
    ratingCount: b.ratingCount,
    servedCount: b.servedCount,
    locationId: b.locationId,
    serviceIds: b.services.map((s) => s.serviceId),
  }));

  return {
    organization: org,
    locations: mappedLocations,
    services: mappedServices,
    barbers: mappedBarbers,
  };
}

/**
 * Agrupa dias com o mesmo horário: "Seg a Sex 10h às 21h · Sáb 9h às 19h".
 * Ler sete linhas idênticas é ruído; o cliente quer a regra, não a tabela.
 */
export function summarizeHours(
  hours: { weekday: number; openMin: number; closeMin: number; closed: boolean }[],
): string {
  const open = [...hours].sort((a, b) => a.weekday - b.weekday).filter((h) => !h.closed);
  if (open.length === 0) return "Fechado";

  const groups: { from: number; to: number; openMin: number; closeMin: number }[] = [];

  for (const h of open) {
    const last = groups[groups.length - 1];
    if (last && last.to === h.weekday - 1 && last.openMin === h.openMin && last.closeMin === h.closeMin) {
      last.to = h.weekday;
    } else {
      groups.push({ from: h.weekday, to: h.weekday, openMin: h.openMin, closeMin: h.closeMin });
    }
  }

  return groups
    .map((g) => {
      const range =
        g.from === g.to
          ? WEEKDAY_SHORT[g.from]
          : `${WEEKDAY_SHORT[g.from]} a ${WEEKDAY_SHORT[g.to]}`;
      return `${range} ${minutesToHHMM(g.openMin)}–${minutesToHHMM(g.closeMin)}`;
    })
    .join(" · ");
}

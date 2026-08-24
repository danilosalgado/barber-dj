import { notFound } from "next/navigation";

import { ManageBooking } from "@/components/manage-booking";
import { STATUS_LABEL } from "@/domain/appointment-status";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { isValidManageToken } from "@/lib/tokens";
import { toLocalDate, toLocalMinutes, minutesToHHMM } from "@/domain/time";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

/**
 * Portal do cliente **sem login**.
 *
 * A credencial é o próprio link, assinado com HMAC. Token adulterado é
 * rejeitado antes de qualquer consulta ao banco — sem enumeração possível.
 */
export default async function ManagePage({ params }: Props) {
  const { token } = await params;

  if (!isValidManageToken(token, env().BOOKING_TOKEN_SECRET)) notFound();

  const appointment = await prisma.appointment.findUnique({
    where: { manageToken: token },
    include: {
      services: { orderBy: { position: "asc" } },
      barber: { select: { name: true } },
      client: { select: { name: true, visitsCount: true, totalSpentCents: true } },
      location: { select: { name: true, addressLine: true, city: true, phone: true } },
      organization: {
        select: { name: true, slug: true, timezone: true, whatsapp: true, cancelFreeUntilHours: true },
      },
    },
  });
  if (!appointment) notFound();

  const tz = appointment.organization.timezone;

  return (
    <ManageBooking
      token={token}
      status={appointment.status}
      statusLabel={STATUS_LABEL[appointment.status]}
      code={appointment.code}
      clientName={appointment.client.name}
      visitsCount={appointment.client.visitsCount}
      totalSpentCents={appointment.client.totalSpentCents}
      serviceNames={appointment.services.map((s) => s.nameSnapshot)}
      barberName={appointment.barber.name}
      locationName={appointment.location.name}
      addressLine={`${appointment.location.addressLine}, ${appointment.location.city}`}
      date={toLocalDate(appointment.startsAt, tz)}
      time={minutesToHHMM(toLocalMinutes(appointment.startsAt, tz))}
      totalCents={appointment.totalCents}
      shopSlug={appointment.organization.slug}
      shopName={appointment.organization.name}
      whatsapp={appointment.organization.whatsapp}
      cancelFreeUntilHours={appointment.organization.cancelFreeUntilHours}
      startsAtIso={appointment.startsAt.toISOString()}
    />
  );
}

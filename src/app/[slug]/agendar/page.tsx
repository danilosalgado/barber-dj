import Link from "next/link";
import { notFound } from "next/navigation";

import { BookingFlow } from "@/components/booking-flow";
import { getBookingData } from "@/server/public-queries";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function BookingPage({ params }: Props) {
  const { slug } = await params;
  const data = await getBookingData(slug);
  if (!data) notFound();

  return (
    <main className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-bone-50/8 bg-ink-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5">
          <Link href={`/${slug}`} className="display text-base tracking-wide">
            {data.organization.name}
          </Link>
          <span className="text-[11px] uppercase tracking-widest text-bone-600">
            Sem cadastro
          </span>
        </div>
      </header>

      <BookingFlow
        organizationId={data.organization.id}
        organizationName={data.organization.name}
        locations={data.locations}
        services={data.services}
        barbers={data.barbers}
        cancelFreeUntilHours={data.organization.cancelFreeUntilHours}
      />
    </main>
  );
}

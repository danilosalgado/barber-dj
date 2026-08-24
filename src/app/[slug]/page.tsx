import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Stars } from "@/components/ui";
import { formatBRL, formatDuration } from "@/domain/pricing";
import { getBookingData } from "@/server/public-queries";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getBookingData(slug);
  if (!data) return { title: "Barbearia não encontrada" };

  return {
    title: data.organization.name,
    description: data.organization.tagline ?? undefined,
  };
}

/** Vitrine pública da barbearia: barberos.app/<slug> */
export default async function ShopPage({ params }: Props) {
  const { slug } = await params;
  const data = await getBookingData(slug);
  if (!data) notFound();

  const { organization: org, locations, services, barbers } = data;

  return (
    <main>
      <header className="border-b border-bone-50/8">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <span className="display text-lg tracking-wide">{org.name}</span>
          <Link href={`/${slug}/agendar`} className="btn btn-primary !py-2.5 !text-[11px]">
            Agendar
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-4 py-20 sm:py-28">
        <p className="eyebrow">{locations.map((l) => l.name).join(" · ")}</p>
        <h1 className="display mt-5 max-w-2xl text-4xl leading-[1.1] sm:text-6xl">
          {org.tagline ?? "A cadeira está pronta."}
        </h1>
        {org.about ? (
          <p className="mt-6 max-w-xl text-base leading-relaxed text-bone-400">{org.about}</p>
        ) : null}

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href={`/${slug}/agendar`} className="btn btn-primary">
            Agendar horário
          </Link>
          {org.whatsapp ? (
            <a
              className="btn btn-ghost"
              href={`https://wa.me/${org.whatsapp}`}
              target="_blank"
              rel="noreferrer"
            >
              Falar no WhatsApp
            </a>
          ) : null}
        </div>

        <p className="mt-6 text-xs text-bone-600">
          Sem cadastro. Sem senha. Leva menos de um minuto.
        </p>
      </section>

      {/* Serviços */}
      <section className="border-t border-bone-50/8">
        <div className="mx-auto max-w-5xl px-4 py-16">
          <p className="eyebrow">Serviços</p>
          <h2 className="display mt-3 text-3xl">Preço na mesa, sem surpresa</h2>

          <div className="mt-10 grid gap-x-10 gap-y-1 sm:grid-cols-2">
            {services.map((s) => (
              <div
                key={s.id}
                className="flex items-baseline gap-3 border-b border-bone-50/8 py-4"
              >
                <div className="min-w-0">
                  <p className="text-[15px] text-bone-50">{s.name}</p>
                  {s.description ? (
                    <p className="mt-0.5 text-xs text-bone-600">{s.description}</p>
                  ) : null}
                </div>
                <div className="flex-1 border-b border-dotted border-bone-50/15" />
                <div className="shrink-0 text-right">
                  <p className="display text-base text-brass-400">{formatBRL(s.priceCents)}</p>
                  <p className="text-[11px] text-bone-600">{formatDuration(s.durationMin)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Equipe */}
      <section className="border-t border-bone-50/8">
        <div className="mx-auto max-w-5xl px-4 py-16">
          <p className="eyebrow">Equipe</p>
          <h2 className="display mt-3 text-3xl">Quem vai te atender</h2>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {barbers.map((b) => (
              <div key={b.id} className="card p-5">
                <div className="flex items-center gap-3">
                  <span className="display flex h-12 w-12 items-center justify-center rounded-full border border-brass-500/40 text-brass-400">
                    {b.name.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] text-bone-50">{b.name}</p>
                    <div className="flex items-center gap-2">
                      <Stars value={b.ratingAvg} />
                      <span className="text-[11px] text-bone-600">{b.ratingAvg.toFixed(1)}</span>
                    </div>
                  </div>
                </div>
                {b.specialties.length > 0 && (
                  <p className="mt-3 text-xs text-bone-400">{b.specialties.join(" · ")}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Unidades */}
      <section className="border-t border-bone-50/8">
        <div className="mx-auto max-w-5xl px-4 py-16">
          <p className="eyebrow">Onde estamos</p>
          <h2 className="display mt-3 text-3xl">Nossas unidades</h2>

          <div className="mt-10 grid gap-3 md:grid-cols-3">
            {locations.map((l) => (
              <div key={l.id} className="card flex flex-col p-6">
                {l.headline ? <p className="eyebrow">{l.headline}</p> : null}
                <p className="display mt-1 text-xl">{l.name}</p>
                <p className="mt-3 text-sm text-bone-400">{l.addressLine}</p>
                <p className="mt-1 text-xs text-bone-600">{l.hoursSummary}</p>
                <div className="mt-auto pt-6">
                  <Link href={`/${slug}/agendar`} className="btn btn-ghost w-full !py-2.5">
                    Agendar aqui
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-bone-50/8 py-10 text-center">
        <p className="text-xs text-bone-600">
          {org.name} · agendamento por{" "}
          <Link href="/" className="text-brass-500 hover:text-brass-400">
            BARBER OS
          </Link>
        </p>
      </footer>
    </main>
  );
}

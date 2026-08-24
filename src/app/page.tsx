import Link from "next/link";

const DEMO_SLUG = "black-jack-barber";

const PAINS = [
  "Horários vazios que ninguém preencheu",
  "Cliente que não apareceu e não avisou",
  "Cliente sumido há três meses",
  "Responder “tem horário amanhã?” trinta vezes por dia",
  "Planilha que só você entende",
  "Caderno de agenda rasurado",
];

const MODULES = [
  { title: "Agenda", copy: "Dia, semana e lista. Arrastar para remarcar. Sem furo, sem sobreposição." },
  { title: "Agendamento sem cadastro", copy: "O cliente reserva em menos de um minuto. Sem conta, sem senha." },
  { title: "CRM", copy: "Histórico, ticket médio, barbeiro favorito e quem parou de voltar." },
  { title: "WhatsApp", copy: "Confirmação, lembrete de 24h e 2h, pós-atendimento e reativação." },
  { title: "Financeiro", copy: "Caixa do dia, formas de pagamento e comissão calculada sozinha." },
  { title: "Multiunidade", copy: "Uma marca, várias casas, permissões separadas por papel." },
];

export default function LandingPage() {
  return (
    <main>
      <header className="border-b border-bone-50/8">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <span className="display text-lg tracking-[0.2em]">BARBER OS</span>
          <Link href={`/${DEMO_SLUG}`} className="btn btn-ghost !py-2.5 !text-[11px]">
            Ver demonstração
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-4 py-24 sm:py-32">
        <p className="eyebrow">Software de gestão para barbearias</p>
        <h1 className="display mt-6 max-w-3xl text-5xl leading-[1.05] sm:text-7xl">
          Sua barbearia no automático.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-bone-400">
          Agenda, clientes, pagamentos e WhatsApp em um só lugar. Seu cliente
          agenda sozinho — sem criar conta, sem esperar você responder.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href={`/${DEMO_SLUG}/agendar`} className="btn btn-primary">
            Testar o agendamento
          </Link>
          <Link href="/admin" className="btn btn-ghost">
            Ver o painel
          </Link>
        </div>
      </section>

      <section className="border-t border-bone-50/8">
        <div className="mx-auto max-w-5xl px-4 py-20">
          <p className="eyebrow">O problema</p>
          <h2 className="display mt-3 max-w-xl text-3xl leading-tight sm:text-4xl">
            Toda cadeira vazia é dinheiro que não volta
          </h2>

          <ul className="mt-10 grid gap-x-10 sm:grid-cols-2">
            {PAINS.map((pain) => (
              <li
                key={pain}
                className="flex items-start gap-3 border-b border-bone-50/8 py-4 text-sm text-bone-400"
              >
                <span className="mt-1.5 h-px w-4 shrink-0 bg-danger" />
                {pain}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-bone-50/8">
        <div className="mx-auto max-w-5xl px-4 py-20">
          <p className="eyebrow">O produto</p>
          <h2 className="display mt-3 text-3xl sm:text-4xl">
            Tudo que sua barbearia precisa
          </h2>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((m) => (
              <div key={m.title} className="card p-6">
                <div className="h-px w-8 bg-brass-500" />
                <p className="display mt-4 text-xl">{m.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-bone-400">{m.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-bone-50/8">
        <div className="mx-auto max-w-3xl px-4 py-24 text-center">
          <h2 className="display text-3xl sm:text-4xl">A cadeira está pronta.</h2>
          <p className="mx-auto mt-4 max-w-md text-sm text-bone-400">
            Configure sua barbearia em oito passos e receba seu link de
            agendamento pronto para colar na bio.
          </p>
          <Link href={`/${DEMO_SLUG}/agendar`} className="btn btn-primary mt-8">
            Começar
          </Link>
        </div>
      </section>

      <footer className="border-t border-bone-50/8 py-10 text-center text-xs text-bone-600">
        BARBER OS · projeto de demonstração
      </footer>
    </main>
  );
}

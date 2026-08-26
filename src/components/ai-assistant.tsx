"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Chat flutuante do assistente de IA do painel.
 *
 * Fica disponível em todas as telas do `/admin` (montado no layout). Só faz
 * perguntas de leitura — nunca oferece um botão de "cancelar" ou "enviar"
 * dentro do chat; a ação continua sendo feita na tela certa, com o operador
 * no controle.
 */

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  trace?: { name: string; input: unknown }[];
  error?: boolean;
};

const TOOL_LABELS: Record<string, string> = {
  resumo_do_dia: "resumo do dia",
  agenda_do_dia: "agenda",
  buscar_clientes: "busca de clientes",
  historico_cliente: "histórico do cliente",
  ranking_profissionais: "ranking de profissionais",
  clientes_inativos: "clientes inativos",
};

const SUGGESTIONS = [
  "Como estamos hoje?",
  "Quem tem mais faturamento este mês?",
  "Quais clientes não voltam há 45 dias?",
];

export function AiAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", text: question }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: question,
          history: nextMessages.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: data?.error?.message ?? "Algo deu errado.", error: true },
        ]);
        return;
      }

      setMessages((prev) => [...prev, { role: "assistant", text: data.reply, trace: data.trace }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: "Não consegui falar com o assistente. Verifique sua conexão.", error: true },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-brass-500/40 bg-ink-850 text-brass-400 shadow-lg transition hover:border-brass-500 hover:text-brass-300"
        aria-label={open ? "Fechar assistente de IA" : "Abrir assistente de IA"}
      >
        {open ? "✕" : "IA"}
      </button>

      {open && (
        <div className="animate-rise fixed bottom-20 right-5 z-40 flex h-[32rem] w-[22rem] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-[4px] border border-bone-50/10 bg-ink-900 shadow-2xl">
          <div className="border-b border-bone-50/8 px-4 py-3">
            <p className="eyebrow">Assistente</p>
            <p className="display text-sm text-bone-50">O que você quer saber sobre a barbearia?</p>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {messages.length === 0 && (
              <div className="space-y-2">
                <p className="text-xs text-bone-600">Sugestões:</p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="block w-full rounded-[3px] border border-bone-50/10 px-3 py-2 text-left text-xs text-bone-300 transition hover:border-brass-500/50 hover:text-brass-300"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={`max-w-[85%] rounded-[4px] px-3 py-2 text-sm ${
                    m.role === "user"
                      ? "bg-brass-500 text-ink-950"
                      : m.error
                        ? "border border-danger/30 bg-danger/10 text-bone-200"
                        : "border border-bone-50/8 bg-ink-850 text-bone-200"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.trace && m.trace.length > 0 && (
                    <p className="mt-1.5 text-[10px] uppercase tracking-wider text-bone-600">
                      Consultei: {m.trace.map((t) => TOOL_LABELS[t.name] ?? t.name).join(", ")}
                    </p>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-[4px] border border-bone-50/8 bg-ink-850 px-3 py-2 text-sm text-bone-600">
                  Consultando…
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2 border-t border-bone-50/8 p-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre agenda, clientes, faturamento…"
              className="field !py-2 text-sm"
              disabled={loading}
            />
            <button type="submit" className="btn btn-primary !px-4 !py-2 !text-[11px]" disabled={loading || !input.trim()}>
              Enviar
            </button>
          </form>
        </div>
      )}
    </>
  );
}

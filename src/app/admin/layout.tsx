import Link from "next/link";

import { AiAssistant } from "@/components/ai-assistant";

const NAV = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/agenda", label: "Agenda" },
  { href: "/admin/clientes", label: "Clientes" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-bone-50/8">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-4">
          <Link href="/admin" className="display shrink-0 text-base tracking-[0.2em]">
            BARBER OS
          </Link>
          <nav className="flex gap-1 overflow-x-auto">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="shrink-0 rounded-[3px] px-3 py-1.5 text-xs uppercase tracking-wider text-bone-400 transition hover:bg-ink-850 hover:text-bone-50"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      {children}
      <AiAssistant />
    </div>
  );
}

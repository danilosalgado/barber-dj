import type { ReactNode } from "react";

/** Primitivos visuais compartilhados. Sem lógica de negócio aqui. */

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="eyebrow">{children}</p>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="display mt-3 text-3xl leading-tight text-bone-50 sm:text-4xl">{children}</h2>
  );
}

export function Rule() {
  return <div className="hairline my-10" />;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="h-px w-10 bg-brass-500" />
      <p className="display text-lg text-bone-50">{title}</p>
      <p className="max-w-sm text-sm text-bone-400">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function SlotSkeleton() {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="skeleton h-11 rounded-[4px]" />
      ))}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-warning/15 text-warning border-warning/30",
  CONFIRMED: "bg-brass-500/15 text-brass-300 border-brass-500/30",
  CHECKED_IN: "bg-success/15 text-success border-success/30",
  IN_PROGRESS: "bg-success/25 text-success border-success/40",
  COMPLETED: "bg-bone-50/10 text-bone-200 border-bone-50/20",
  CANCELLED: "bg-danger/15 text-danger border-danger/30",
  NO_SHOW: "bg-danger/25 text-danger border-danger/40",
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 text-[11px] font-medium tracking-wide ${
        STATUS_STYLES[status] ?? STATUS_STYLES.COMPLETED
      }`}
    >
      {label}
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  const rounded = Math.round(value);
  return (
    <span className="text-xs tracking-widest text-brass-500" aria-label={`${value} de 5`}>
      {"★".repeat(rounded)}
      <span className="text-bone-600">{"★".repeat(5 - rounded)}</span>
    </span>
  );
}

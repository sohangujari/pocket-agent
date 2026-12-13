import Link from "next/link";
import { cn } from "@/lib/cn";
import { statusTone, toneClass } from "@/lib/format";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[0.75rem] font-medium text-[var(--ink-faint)] mb-1">
            {eyebrow}
          </p>
        )}
        <h1 className="display text-[1.5rem] sm:text-[1.75rem]">{title}</h1>
        {description && (
          <p className="mt-1.5 text-[0.875rem] text-[var(--ink-muted)] max-w-[62ch] leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-[0.75rem] font-medium text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1.5 text-[1.5rem] leading-none font-semibold tracking-tight tabular-nums">{value}</p>
      {hint && <p className="mt-1.5 text-[0.72rem] text-[var(--ink-faint)]">{hint}</p>}
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  return (
    <span className={cn("chip", toneClass(statusTone(status)))}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {status.replaceAll("_", " ")}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card-flat flex flex-col items-center justify-center text-center px-6 py-12 border-dashed">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] border border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--ink-muted)]">
          {icon}
        </div>
      )}
      <p className="text-[0.9rem] font-semibold">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-[42ch] text-[0.82rem] leading-relaxed text-[var(--ink-muted)]">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SectionTitle({
  title,
  action,
  href,
}: {
  title: string;
  action?: string;
  href?: string;
}) {
  return (
    <div className="flex items-center justify-between mb-3">
      <h2 className="text-[0.875rem] font-semibold text-[var(--ink)]">
        {title}
      </h2>
      {action && href && (
        <Link href={href} className="text-[0.75rem] text-[var(--ink-muted)] hover:text-[var(--ink)]">
          {action} →
        </Link>
      )}
    </div>
  );
}

export function RiskChip({ risk }: { risk: string }) {
  const tone =
    risk === "dangerous" ? "chip-danger" : risk === "caution" ? "chip-butter" : "chip-ok";
  return <span className={cn("chip", tone)}>{risk}</span>;
}

import type { ReactNode } from "react";

export interface TabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: ReactNode;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  fullWidth = false,
  className = ""
}: {
  options: ReadonlyArray<TabOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  fullWidth?: boolean;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${fullWidth ? "flex w-full" : "inline-flex w-full sm:w-auto"} max-w-full flex-wrap gap-1 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex min-h-10 ${fullWidth ? "flex-1" : "flex-1 sm:flex-initial"} cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
              active
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[0_2px_6px_rgba(15,26,23,0.08)] ring-1 ring-black/5"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {opt.icon}
            <span className="truncate">{opt.label}</span>
            {typeof opt.count === "number" && (
              <span
                className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  active
                    ? "bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                    : "bg-black/6 text-[var(--ink-muted)]"
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function FilterPills<T extends string>({
  options,
  value,
  onChange,
  ariaLabel
}: {
  options: ReadonlyArray<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="no-scrollbar flex snap-x items-center gap-2 overflow-x-auto py-0.5"
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex min-h-9 shrink-0 snap-start cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all duration-150 active:scale-[0.97] ${
              active
                ? "bg-[var(--brand-primary)] text-white shadow-[0_3px_10px_rgba(15,118,110,0.28)]"
                : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--brand-primary)]/60 hover:text-[var(--ink-primary)]"
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === "number" && (
              <span
                className={`tabular-nums text-[10px] font-extrabold ${
                  active ? "text-emerald-100" : "text-[var(--ink-muted)]"
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

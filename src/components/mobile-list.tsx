import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Card list shown instead of a table on small screens. Pair with a `hidden md:block` table. */
export function MobileList({
  children,
  loading,
  empty,
}: {
  children: ReactNode;
  loading?: boolean;
  empty?: ReactNode;
}) {
  return (
    <div className="space-y-2 md:hidden">
      {loading &&
        Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      {!loading && empty}
      {children}
    </div>
  );
}

export function MobileCard({
  leading,
  title,
  subtitle,
  badge,
  meta,
  actions,
  onClick,
  selected,
}: {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  meta?: Array<{ label: string; value: ReactNode }>;
  actions?: ReactNode;
  onClick?: () => void;
  selected?: boolean;
}) {
  const shown = (meta ?? []).filter((m) => m.value !== null && m.value !== undefined);
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-3 text-sm transition-colors",
        onClick && "cursor-pointer active:bg-muted/40",
        selected && "border-primary/50 bg-primary/[0.06]",
      )}
      onClick={onClick}
    >
      <div className="flex items-start gap-3">
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium leading-snug">{title}</p>
          {subtitle && (
            <p className="mt-0.5 break-words text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {shown.length > 0 && (
        <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-2.5">
          {shown.map((m) => (
            <div key={m.label} className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                {m.label}
              </dt>
              <dd className="break-words text-[13px]">{m.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {actions && (
        <div
          className="mt-2.5 flex flex-wrap items-center gap-1 border-t pt-2"
          onClick={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

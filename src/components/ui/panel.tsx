import Link from "next/link";
import { ArrowRight, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** White card with a title row; the base container for dashboard sections. */
export function Panel({
  title,
  icon: Icon,
  count,
  action,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  title?: React.ReactNode;
  icon?: LucideIcon;
  count?: number;
  action?: { href: string; label: string };
}) {
  return (
    <section
      className={cn(
        "@container min-w-0 rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] sm:p-6",
        className,
      )}
      {...props}
    >
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && (
            <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
              {Icon && (
                <Icon
                  className="size-5 text-muted-foreground"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
              <span>
                {title}
                {count !== undefined && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    ({count})
                  </span>
                )}
              </span>
            </h2>
          )}
          {action && (
            <Link
              href={action.href}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              {action.label}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

const statTones = {
  red: "bg-[var(--tone-red-bg)] text-[var(--tone-red-fg)]",
  amber: "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-fg)]",
  neutral: "bg-[var(--tone-gray-bg)] text-[var(--tone-gray-fg)]",
  green: "bg-[var(--tone-green-bg)] text-[var(--tone-green-fg)]",
  violet: "bg-[var(--tone-violet-bg)] text-[var(--tone-violet-fg)]",
  blue: "bg-[var(--tone-blue-bg)] text-[var(--tone-blue-fg)]",
};

/** KPI tile. Renders as a link when href is given. */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "neutral",
  href,
  highlight,
}: {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  tone?: keyof typeof statTones;
  href?: string;
  highlight?: boolean;
}) {
  const body = (
    <>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg",
          statTones[tone],
        )}
      >
        <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium leading-tight text-muted-foreground">
          {label}
        </span>
        <span className="mt-0.5 block text-2xl font-semibold tabular-nums tracking-tight">
          {value}
        </span>
      </span>
      {href && (
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      )}
    </>
  );
  const className = cn(
    "group flex min-w-0 items-center gap-3.5 rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)]",
    highlight && "border-primary/25 bg-accent",
    href &&
      "transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
  );
  return href ? (
    <a href={href} className={className}>
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  );
}

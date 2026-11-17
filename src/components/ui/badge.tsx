import { cn } from "@/lib/utils";

export type Tone = "neutral" | "blue" | "red" | "amber" | "green" | "violet";

const tones: Record<Tone, string> = {
  neutral: "bg-[var(--tone-gray-bg)] text-[var(--tone-gray-fg)]",
  blue: "bg-[var(--tone-blue-bg)] text-[var(--tone-blue-fg)]",
  red: "bg-[var(--tone-red-bg)] text-[var(--tone-red-fg)]",
  amber: "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-fg)]",
  green: "bg-[var(--tone-green-bg)] text-[var(--tone-green-fg)]",
  violet: "bg-[var(--tone-violet-bg)] text-[var(--tone-violet-fg)]",
};

export function Badge({
  className,
  tone = "neutral",
  dot = false,
  children,
  ...props
}: React.ComponentProps<"span"> & {
  /** "alert" is kept as an alias for red. */
  tone?: Tone | "alert";
  dot?: boolean;
}) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium leading-5",
        tones[tone === "alert" ? "red" : tone],
        className,
      )}
      {...props}
    >
      {dot && (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-current opacity-80"
        />
      )}
      {children}
    </span>
  );
}

const statusTones: Record<string, Tone> = {
  "In Progress": "blue",
  "In Review": "violet",
  "Changes Requested": "amber",
  "Pending Acceptance": "amber",
  Completed: "green",
  Accepted: "green",
  Active: "green",
  Cancelled: "neutral",
  Rejected: "red",
  "On Hold": "amber",
  Blocked: "red",
  Overdue: "red",
};
export function statusTone(label: string): Tone {
  return statusTones[label] ?? "neutral";
}
const priorityTones: Record<string, Tone> = {
  Critical: "red",
  High: "red",
  Medium: "amber",
  Low: "neutral",
};
export function PriorityBadge({ label }: { label: string }) {
  return (
    <Badge tone={priorityTones[label] ?? "neutral"} dot>
      {label}
    </Badge>
  );
}
export function StatusBadge({ label }: { label: string }) {
  return <Badge tone={statusTone(label)}>{label}</Badge>;
}

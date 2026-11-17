import { Badge } from "./ui/badge";

/** Due-date status chip shared by Home and My Work. */
export function DueChip({ label }: { label: string | null }) {
  if (label === "overdue") return <Badge tone="red">Overdue</Badge>;
  if (label === "today") return <Badge tone="amber">Due today</Badge>;
  if (label === "soon") return <Badge tone="amber">Due soon</Badge>;
  return null;
}

/** Whole days from today (YYYY-MM-DD) to a due date; negative when late. */
export function daysUntil(due: string, today: string) {
  return Math.round(
    (Date.parse(due.slice(0, 10)) - Date.parse(today.slice(0, 10))) / 86400000,
  );
}

export function priorityMarker(priority: string) {
  return (
    {
      critical: "bg-[var(--tone-red-fg)]",
      high: "bg-[#e5484d]",
      medium: "bg-[#f0a32c]",
      low: "bg-[#c5ccd1]",
    }[priority] ?? "bg-[#c5ccd1]"
  );
}

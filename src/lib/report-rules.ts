import { primaryRole, type RolePrincipal } from "./roles";
import { localCalendarDate } from "./project-rules";
import { workDayBounds } from "./work-time-rules";
export function canViewReports(user: RolePrincipal) {
  return ["manager", "department_head"].includes(primaryRole(user));
}
export function taskCompletion(completed: number, total: number) {
  return total ? Math.round((completed * 100) / total) : null;
}
export function reportingWeek(now: Date) {
  const today = localCalendarDate(now),
    date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  const startDate = date.toISOString().slice(0, 10);
  // Calendar arithmetic, then M08 organization-midnight conversion. Organization
  // timezone is the existing Asia/Kolkata; UTC noon is within that calendar day.
  const start = workDayBounds(date).start;
  date.setUTCDate(date.getUTCDate() + 6);
  const endDate = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 1);
  return { start, end: workDayBounds(date).start, startDate, endDate, today };
}
export const reportTaskFilters = [
  "open",
  "completed",
  "overdue",
  "reviews",
  "blockers",
  "management",
  "manager_action",
  "assigned",
  "assigned_overdue",
  "in_progress",
  "all",
] as const;
export type ReportTaskFilter = (typeof reportTaskFilters)[number];

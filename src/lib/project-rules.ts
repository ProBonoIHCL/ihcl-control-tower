import { primaryRole, type RolePrincipal } from "./roles";

export const projectStatuses = [
  "planned",
  "active",
  "on_hold",
  "completed",
  "cancelled",
] as const;
export const milestoneStatuses = [
  "planned",
  "in_progress",
  "completed",
  "cancelled",
] as const;
export const statusLabels: Record<string, string> = {
  planned: "Planned",
  active: "Active",
  on_hold: "On Hold",
  completed: "Completed",
  cancelled: "Cancelled",
  in_progress: "In Progress",
};
export const organizationTimeZone = "Asia/Kolkata";
export function canCreateProject(user: RolePrincipal) {
  return ["manager", "department_head"].includes(primaryRole(user));
}
export function isProjectManager(
  user: RolePrincipal & { id: string },
  project: { managerId: string },
) {
  return primaryRole(user) === "manager" && user.id === project.managerId;
}
export function isClosed(status: string) {
  return status === "completed" || status === "cancelled";
}
export function localCalendarDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: organizationTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function isOverdue(target: string, status: string, now = new Date()) {
  return !isClosed(status) && target.slice(0, 10) < localCalendarDate(now);
}
export function formatCalendarDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))
    : "Not set";
}
export const projectActionLabels: Record<string, string> = {
  project_created: "Project created",
  project_updated: "Project details updated",
  project_status_changed: "Project status changed",
  project_manager_transferred: "Project manager transferred",
  project_member_added: "Project member added",
  project_member_removed: "Project member removed",
  milestone_created: "Milestone created",
  milestone_updated: "Milestone updated",
  milestone_completed: "Milestone completed",
  milestone_cancelled: "Milestone cancelled",
  milestones_reordered: "Milestones reordered",
};

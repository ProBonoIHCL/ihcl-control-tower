import { primaryRole, type RolePrincipal } from "./roles";
export const assignmentLabels: Record<string, string> = {
  unassigned: "Unassigned",
  pending_acceptance: "Pending Acceptance",
  accepted: "Accepted",
  rejected: "Rejected",
};
export const assignmentActions: Record<string, string> = {
  task_assigned: "Task assigned",
  assignment_accepted: "Assignment accepted",
  assignment_rejected: "Assignment rejected",
  task_reassigned: "Task reassigned",
  assignment_returned: "Assignment returned to manager",
  reviewer_changed: "Reviewer changed",
};
export function eligibleOperationalUser(user: RolePrincipal) {
  return ["employee", "manager"].includes(primaryRole(user));
}
export function actionOwnerId(
  task: { status: string; assignmentStatus: string; assigneeId: string | null },
  managerId: string,
): string | null {
  if (task.status === "cancelled") return null;
  return task.assignmentStatus === "pending_acceptance" ||
    task.assignmentStatus === "accepted"
    ? task.assigneeId
    : managerId;
}
export const clearAssignment = {
  assigneeId: null,
  reviewerId: null,
  assignedById: null,
  assignmentStatus: "unassigned" as const,
  assignedAt: null,
  acknowledgedAt: null,
  rejectionReason: null,
};

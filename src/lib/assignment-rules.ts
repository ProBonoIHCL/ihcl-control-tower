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
  task: {
    status: string;
    assignmentStatus: string;
    assigneeId: string | null;
    reviewerId?: string | null;
    blocker?: {
      resolver: { id: string; name: string };
      resolverEligible: boolean;
    } | null;
  },
  managerId: string,
): string | null {
  if (task.status === "cancelled" || task.status === "completed") return null;
  if (task.assignmentStatus === "accepted" && task.reviewerId === null)
    return managerId;
  if (task.blocker)
    return task.assignmentStatus === "accepted" &&
      task.assigneeId &&
      task.blocker.resolverEligible
      ? task.blocker.resolver.id
      : managerId;
  if (task.status === "in_review") return task.reviewerId ?? managerId;
  return task.assignmentStatus === "pending_acceptance" ||
    task.assignmentStatus === "accepted"
    ? task.assigneeId
    : managerId;
}
export function taskActionOwner<T extends { id: string; name: string }>(
  task: {
    status: string;
    assignmentStatus: string;
    assigneeId: string | null;
    reviewerId: string | null;
    assignee: T | null;
    reviewer: T | null;
    blocker?: {
      resolver: { id: string; name: string };
      resolverEligible: boolean;
    } | null;
  },
  manager: T,
) {
  const id = actionOwnerId(task, manager.id);
  return id === null
    ? null
    : id === manager.id
      ? manager
      : task.blocker && id === task.blocker.resolver.id
        ? task.blocker.resolver
        : id === task.reviewerId
          ? task.reviewer
          : task.assignee;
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

import type { Task } from "../generated/prisma/client";
export const assignmentPeople = {
  assignee: { select: { id: true, name: true } },
  reviewer: { select: { id: true, name: true } },
  assignedBy: { select: { id: true, name: true } },
} as const;
export function assignmentSnapshot(
  task: Task & {
    assignee?: { name: string } | null;
    reviewer?: { name: string } | null;
    assignedBy?: { name: string } | null;
  },
) {
  return {
    assignmentStatus: task.assignmentStatus,
    assigneeId: task.assigneeId,
    assigneeName: task.assignee?.name ?? null,
    reviewerId: task.reviewerId,
    reviewerName: task.reviewer?.name ?? null,
    assignedById: task.assignedById,
    assignedByName: task.assignedBy?.name ?? null,
    assignedAt: task.assignedAt?.toISOString() ?? null,
    acknowledgedAt: task.acknowledgedAt?.toISOString() ?? null,
    rejectionReason: task.rejectionReason,
    status: task.status,
  };
}

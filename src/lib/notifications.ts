import type { NotificationType } from "../generated/prisma/client";
import type { Database } from "./authorization";

export type NotificationDraft = {
  recipientId: string | null | undefined;
  type: NotificationType;
  title: string;
  message: string;
  projectId: string;
  taskId?: string | null;
};

/**
 * Persist notifications for one workflow event inside the caller's transaction.
 * The event's activity id makes each (event, recipient) pair unique, so a
 * rolled-back mutation leaves nothing behind and duplicate writes collapse.
 * The actor is never notified about their own action, and disabled accounts
 * are skipped.
 */
export async function notifyEvent(
  db: Database,
  event: { activityId: string; actorId: string },
  drafts: NotificationDraft[],
) {
  const wanted = drafts.filter(
    (d): d is NotificationDraft & { recipientId: string } =>
      !!d.recipientId && d.recipientId !== event.actorId,
  );
  if (!wanted.length) return 0;
  const active = new Set(
    (
      await db.user.findMany({
        where: {
          id: { in: [...new Set(wanted.map((d) => d.recipientId))] },
          banned: false,
        },
        select: { id: true },
      })
    ).map((u) => u.id),
  );
  return createNotifications(
    db,
    wanted
      .filter((d) => active.has(d.recipientId))
      .map((d) => ({
        ...d,
        dedupeKey: `${event.activityId}:${d.recipientId}`,
      })),
  );
}

export async function createNotifications(
  db: Database,
  rows: (NotificationDraft & { recipientId: string; dedupeKey: string })[],
) {
  if (!rows.length) return 0;
  const { count } = await db.notification.createMany({
    data: rows.map((r) => ({
      recipientId: r.recipientId,
      type: r.type,
      title: r.title,
      message: r.message,
      projectId: r.projectId,
      taskId: r.taskId ?? null,
      dedupeKey: r.dedupeKey,
    })),
    // Retries and concurrent writers meet the unique dedupe key.
    skipDuplicates: true,
  });
  return count;
}

type TaskRef = {
  id: string;
  title: string;
  assigneeId: string | null;
  reviewerId: string | null;
};
type ProjectRef = { id: string; name: string; managerId: string };

const quoted = (title: string) => `“${title}”`;

/** Recipients and wording for task workflow events (M06–M09 services). */
export function taskEventDrafts(
  action: string,
  actorName: string,
  project: ProjectRef,
  task: TaskRef,
  extra: { resolverId?: string } = {},
): NotificationDraft[] {
  const base = { projectId: project.id, taskId: task.id };
  const where = `${quoted(task.title)} in ${project.name}`;
  switch (action) {
    case "task_assigned":
      return [
        {
          ...base,
          recipientId: task.assigneeId,
          type: "task_assigned",
          title: "New task assigned",
          message: `${actorName} assigned you ${where}. Accept or reject it.`,
        },
      ];
    case "task_reassigned":
      return [
        {
          ...base,
          recipientId: task.assigneeId,
          type: "task_reassigned",
          title: "Task reassigned to you",
          message: `${actorName} reassigned ${where} to you. Accept or reject it.`,
        },
      ];
    case "assignment_rejected":
      return [
        {
          ...base,
          recipientId: project.managerId,
          type: "assignment_rejected",
          title: "Assignment rejected",
          message: `${actorName} rejected ${where}. Reassign or return it.`,
        },
      ];
    case "task_submitted":
      return [
        {
          ...base,
          recipientId: task.reviewerId,
          type: "work_submitted",
          title: "Work submitted for review",
          message: `${actorName} submitted ${where} for your review.`,
        },
      ];
    case "task_changes_requested":
      return [
        {
          ...base,
          recipientId: task.assigneeId,
          type: "changes_requested",
          title: "Changes requested",
          message: `${actorName} requested changes on ${where}.`,
        },
      ];
    case "task_completed":
      return [
        {
          ...base,
          recipientId: task.assigneeId,
          type: "submission_approved",
          title: "Submission approved",
          message: `${actorName} approved ${where}. The task is complete.`,
        },
      ];
    case "blocker_reported":
      return [
        {
          ...base,
          recipientId: extra.resolverId,
          type: "blocker_reported",
          title: "Blocker to resolve",
          message: `${actorName} reported a blocker on ${where} and named you to resolve it.`,
        },
      ];
    case "blocker_resolver_changed":
      return [
        {
          ...base,
          recipientId: extra.resolverId,
          type: "blocker_resolver_changed",
          title: "You are now the blocker resolver",
          message: `${actorName} made you the resolver for the blocker on ${where}.`,
        },
      ];
    case "blocker_resolved":
      return [
        {
          ...base,
          recipientId: task.assigneeId,
          type: "blocker_resolved",
          title: "Blocker resolved",
          message: `${actorName} resolved the blocker on ${where}. Work can continue.`,
        },
      ];
    case "reviewer_unavailable":
    case "assignment_returned":
    case "blocker_resolver_unavailable":
      return [
        {
          ...base,
          recipientId: project.managerId,
          type: "management_resolution",
          title: "Manager action required",
          message:
            action === "blocker_resolver_unavailable"
              ? `The blocker resolver on ${where} is no longer available. Choose a new resolver.`
              : action === "reviewer_unavailable"
                ? `The reviewer of ${where} is no longer available. Choose a new reviewer.`
                : `The assignee of ${where} is no longer available. Reassign the task.`,
        },
      ];
    default:
      return [];
  }
}

export function managerTransferDraft(
  actorName: string,
  project: { id: string; name: string },
  incomingId: string,
): NotificationDraft {
  return {
    recipientId: incomingId,
    projectId: project.id,
    type: "project_manager_transferred",
    title: "You now manage a project",
    message: `${actorName} made you the Manager of ${project.name}.`,
  };
}

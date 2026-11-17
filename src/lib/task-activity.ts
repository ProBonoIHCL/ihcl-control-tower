import type {
  PrismaClient,
  Prisma,
  User,
  Project,
} from "../generated/prisma/client";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { timeHistoryScope, workTimeActions } from "./work-time-rules";
import { mayComment } from "./task-comments";
import { presentActivity, detailObject } from "./activity-presentation";
import type { Database } from "./authorization";

export const activityFilters = ["all", "comments", "workflow", "work"] as const;
export type ActivityFilter = (typeof activityFilters)[number];
export const workflowActions = [
  "task_created",
  "subtask_created",
  "task_updated",
  "task_cancelled",
  "task_assigned",
  "assignment_accepted",
  "assignment_rejected",
  "task_reassigned",
  "assignment_returned",
  "reviewer_changed",
  "reviewer_unavailable",
  "task_started",
  "task_submitted",
  "task_changes_requested",
  "task_resumed",
  "task_completed",
  "task_reopened",
] as const;
export async function readTaskActivity(
  db: PrismaClient,
  actor: User,
  project: Project,
  task: { id: string; status: string; milestone: { status: string } | null },
  raw: { filter?: string; page?: string } = {},
) {
  // Count, page and enrichment describe one database snapshot even during new posts.
  return db.$transaction(
    (tx) => readActivitySnapshot(tx, actor, project, task, raw),
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}
async function readActivitySnapshot(
  db: Database,
  actor: User,
  project: Project,
  task: { id: string; status: string; milestone: { status: string } | null },
  raw: { filter?: string; page?: string },
) {
  const filter: ActivityFilter = activityFilters.includes(
    raw.filter as ActivityFilter,
  )
    ? (raw.filter as ActivityFilter)
    : "all";
  const selection: Prisma.AdminActivityWhereInput =
    filter === "comments"
      ? { action: "task_commented" }
      : filter === "work"
        ? {
            action: {
              in: Object.keys(
                workTimeActions,
              ) as (keyof typeof workTimeActions)[],
            },
          }
        : filter === "workflow"
          ? { action: { in: [...workflowActions] } }
          : {};
  const where: Prisma.AdminActivityWhereInput = {
    AND: [
      { projectId: project.id, taskId: task.id },
      timeHistoryScope(actor, project),
      selection,
    ],
  };
  const count = await db.adminActivity.count({ where });
  const pages = Math.max(1, Math.ceil(count / 25));
  const page =
    raw.page === "last"
      ? pages
      : Math.min(
          pages,
          Math.max(1, Math.min(100000, Math.floor(Number(raw.page)) || 1)),
        );
  const rows = await db.adminActivity.findMany({
    where,
    select: {
      id: true,
      action: true,
      createdAt: true,
      actor: { select: { id: true, name: true } },
      details: true,
      workSessionId: true,
      comment: { select: { id: true, text: true } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: (page - 1) * 25,
    take: 25,
  });
  const ids = rows
    .filter((r) =>
      ["task_submitted", "task_completed", "task_changes_requested"].includes(
        r.action,
      ),
    )
    .map((r) => detailObject(r.details).submissionId)
    .filter((id): id is string => typeof id === "string" && id.length <= 128);
  const submissions = ids.length
    ? await db.taskSubmission.findMany({
        where: { taskId: task.id, id: { in: ids } },
        select: {
          id: true,
          note: true,
          deliverableUrl: true,
          reviewNote: true,
        },
      })
    : [];
  return {
    entries: rows.map((r) =>
      presentActivity(
        r,
        submissions.find((s) => s.id === detailObject(r.details).submissionId),
      ),
    ),
    filter,
    page,
    pages,
    total: count,
    hasNext: page < pages,
    canComment: mayComment(actor, project, task),
  };
}
export async function taskActivity(
  db: PrismaClient,
  headers: Headers,
  projectId: string,
  taskId: string,
  raw: { filter?: string; page?: string } = {},
) {
  const { actor, project } = await authorizeProject(db, headers, projectId);
  const task = await db.task.findFirst({
    where: { id: taskId, projectId },
    select: { id: true, status: true, milestone: { select: { status: true } } },
  });
  if (!task) throw new AccountError(404, "Task not found.");
  return readTaskActivity(db, actor, project, task, raw);
}
export type TaskActivity = Awaited<ReturnType<typeof taskActivity>>;

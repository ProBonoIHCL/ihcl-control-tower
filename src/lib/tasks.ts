import type { PrismaClient, Task, Prisma } from "../generated/prisma/client";
import type { Database } from "./authorization";
import { authorizeProject, serialize } from "./projects";
import { isClosed, isProjectManager } from "./project-rules";
import { AccountError } from "./access-error";
import { createTaskSchema, updateTaskSchema } from "./task-validation";
import {
  taskPriorities,
  taskStatuses,
  isTaskTerminal,
  unfinishedTaskStatuses,
} from "./task-rules";
import { assignmentPeople, assignmentSnapshot } from "./assignment-data";
import { assignmentCandidates } from "./assignments";
import {
  clearAssignment,
  taskActionOwner,
  eligibleOperationalUser,
} from "./assignment-rules";
import { invalidateSubmission } from "./submissions";
import { stopWorkSessions } from "./work-session-control";
import { timeHistoryScope } from "./work-time-rules";
import { taskWorkTime } from "./work-session-data";
import { readTaskActivity } from "./task-activity";
import {
  openBlockers,
  withBlocker,
  blockerInclude,
  publicBlocker,
} from "./blocker-data";

const taskInclude = {
  ...openBlockers,
  ...assignmentPeople,
  milestone: { select: { id: true, name: true, status: true } },
  parent: { select: { id: true, title: true, status: true } },
  creator: { select: { id: true, name: true } },
  _count: { select: { subtasks: true } },
} as const;
function dto<T extends { estimatedHours: Task["estimatedHours"] }>(task: T) {
  const { estimatedHours, ...rest } = task;
  return serialize({
    ...rest,
    estimatedHours: estimatedHours?.toString() ?? null,
  });
}
export type TaskQuery = {
  taskQ?: string;
  taskStatus?: string;
  taskPriority?: string;
  taskMilestone?: string;
  taskSort?: string;
  taskPage?: string;
  taskBlocked?: string;
};
export function taskQuery(raw: Record<string, unknown>): TaskQuery {
  return Object.fromEntries(
    [
      "taskQ",
      "taskStatus",
      "taskPriority",
      "taskMilestone",
      "taskSort",
      "taskPage",
      "taskBlocked",
    ].map((key) => [key, typeof raw[key] === "string" ? raw[key] : ""]),
  );
}
export async function listTasks(
  db: PrismaClient,
  headers: Headers,
  projectId: string,
  raw: TaskQuery = {},
) {
  const { actor, project } = await authorizeProject(db, headers, projectId);
  const query = taskQuery(raw);
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(query.taskPage) || 1)),
  );
  const where: Prisma.TaskWhereInput = {
    projectId,
    ...(query.taskBlocked === "yes"
      ? { blockers: { some: { status: "open" as const } } }
      : {}),
    ...(query.taskQ
      ? {
          OR: [
            {
              title: {
                contains: query.taskQ.slice(0, 160),
                mode: "insensitive",
              },
            },
            {
              description: {
                contains: query.taskQ.slice(0, 160),
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
    ...(taskStatuses.includes(query.taskStatus as never)
      ? { status: query.taskStatus as (typeof taskStatuses)[number] }
      : {}),
    ...(taskPriorities.includes(query.taskPriority as never)
      ? { priority: query.taskPriority as (typeof taskPriorities)[number] }
      : {}),
    ...(query.taskMilestone
      ? {
          milestoneId:
            query.taskMilestone === "none" ? null : query.taskMilestone,
        }
      : {}),
  };
  const orderBy: Prisma.TaskOrderByWithRelationInput[] =
    query.taskSort === "priority"
      ? [
          { priority: "desc" },
          { dueDate: { sort: "asc", nulls: "last" } },
          { id: "asc" },
        ]
      : [
          { dueDate: { sort: "asc", nulls: "last" } },
          { priority: "desc" },
          { id: "asc" },
        ];
  const rows = await db.task.findMany({
    where,
    include: taskInclude,
    orderBy,
    skip: (page - 1) * 25,
    take: 26,
  });
  const milestones = await db.milestone.findMany({
    where: { projectId },
    select: { id: true, name: true, status: true },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  const manager = await db.user.findUniqueOrThrow({
    where: { id: project.managerId },
    select: { id: true, name: true },
  });
  return {
    project: {
      id: project.id,
      version: project.version,
      status: project.status,
    },
    canManage: isProjectManager(actor, project) && !isClosed(project.status),
    tasks: rows.slice(0, 25).map((row) => ({
      ...dto(withBlocker(row)),
      actionOwner: taskActionOwner(withBlocker(row), manager),
    })),
    milestones,
    query,
    page,
    hasNext: rows.length > 25,
  };
}
export type TaskList = Awaited<ReturnType<typeof listTasks>>;
export async function getTask(
  db: PrismaClient,
  headers: Headers,
  projectId: string,
  id: string,
  historyPage = 1,
  submissionPage = 1,
  timePage = 1,
  blockerPage = 1,
) {
  const { actor, project } = await authorizeProject(db, headers, projectId);
  const task = await db.task.findFirst({
    where: { id, projectId },
    include: {
      ...taskInclude,
      subtasks: {
        include: taskInclude,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  });
  if (!task) throw new AccountError(404, "Task not found.");
  const blockedTask = withBlocker(task);
  const blockersPage = Math.max(
    1,
    Math.min(100000, Math.floor(blockerPage) || 1),
  );
  const blockers = await db.taskBlocker.findMany({
    where: { taskId: id },
    include: blockerInclude,
    orderBy: [{ reportedAt: "desc" }, { id: "desc" }],
    take: 26,
    skip: (blockersPage - 1) * 25,
  });
  const blockerManager = isProjectManager(actor, project);
  const milestones = await db.milestone.findMany({
    where: { projectId },
    select: { id: true, name: true, status: true },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  const page = Math.max(1, Math.min(100000, Math.floor(historyPage) || 1));
  const rows = await db.adminActivity.findMany({
    where: { projectId, taskId: id, ...timeHistoryScope(actor, project) },
    include: { actor: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * 25,
    take: 26,
  });
  const manager = await db.user.findUniqueOrThrow({
    where: { id: project.managerId },
    select: { id: true, name: true },
  });
  const submissionsPage = Math.max(
    1,
    Math.min(100000, Math.floor(submissionPage) || 1),
  );
  const submissionInclude = {
    author: { select: { id: true, name: true } },
    reviewer: { select: { id: true, name: true } },
    reviewedBy: { select: { id: true, name: true } },
  } as const;
  const submissions = await db.taskSubmission.findMany({
    where: { taskId: id },
    include: submissionInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (submissionsPage - 1) * 25,
    take: 26,
  });
  const currentSubmission = await db.taskSubmission.findFirst({
    where: { taskId: id, decision: null, invalidatedAt: null },
    select: { id: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const actionable =
    !isClosed(project.status) &&
    (!task.milestone || !isClosed(task.milestone.status));
  const canExecute =
    actionable &&
    !blockedTask.blocker &&
    task.assignmentStatus === "accepted" &&
    task.assigneeId === actor.id &&
    eligibleOperationalUser(actor) &&
    !!task.reviewerId &&
    !isTaskTerminal(task.status);
  return {
    project: serialize({
      id: project.id,
      name: project.name,
      status: project.status,
      version: project.version,
      managerId: project.managerId,
    }),
    task: {
      ...dto({
        ...blockedTask,
        subtasks: task.subtasks.map((row) => ({
          ...dto(withBlocker(row)),
          actionOwner: taskActionOwner(withBlocker(row), manager),
        })),
      }),
      actionOwner: taskActionOwner(blockedTask, manager),
    },
    canAcknowledge:
      task.status === "open" &&
      task.assignmentStatus === "pending_acceptance" &&
      task.assigneeId === actor.id &&
      !isClosed(project.status),
    candidates:
      isProjectManager(actor, project) &&
      !isClosed(project.status) &&
      !isTaskTerminal(task.status)
        ? await assignmentCandidates(db, projectId)
        : [],
    milestones,
    canManage:
      isProjectManager(actor, project) &&
      !isClosed(project.status) &&
      !isTaskTerminal(task.status) &&
      (!task.milestone || !isClosed(task.milestone.status)),
    canExecute,
    blockers: serialize(
      blockers.slice(0, 25).map((b) => publicBlocker(b, projectId)),
    ),
    blockerPage: blockersPage,
    hasMoreBlockers: blockers.length > 25,
    canReportBlocker:
      actionable &&
      project.status !== "on_hold" &&
      task.status === "in_progress" &&
      task.assignmentStatus === "accepted" &&
      !!task.reviewerId &&
      !blockedTask.blocker &&
      (blockerManager ||
        (task.assigneeId === actor.id && eligibleOperationalUser(actor))),
    canManageBlocker: actionable && blockerManager,
    canResolveBlocker:
      actionable &&
      !!blockedTask.blocker &&
      (blockerManager ||
        (blockedTask.blocker.resolverEligible &&
          blockedTask.blocker.resolverId === actor.id &&
          task.assignmentStatus === "accepted" &&
          !!task.assigneeId &&
          !!task.reviewerId)),
    blockerCandidates:
      actionable && (blockerManager || task.assigneeId === actor.id)
        ? (await assignmentCandidates(db, projectId)).filter(
            (u) => u.id !== task.assigneeId,
          )
        : [],
    canReview:
      actionable &&
      task.status === "in_review" &&
      task.reviewerId === actor.id &&
      eligibleOperationalUser(actor),
    canReopen:
      actionable &&
      task.status === "completed" &&
      (!task.parent || !isTaskTerminal(task.parent.status)) &&
      isProjectManager(actor, project),
    submissions: serialize(submissions.slice(0, 25)),
    submissionPage: submissionsPage,
    hasMoreSubmissions: submissions.length > 25,
    currentSubmissionId: currentSubmission?.id ?? null,
    time: await taskWorkTime(db, headers, projectId, id, timePage),
    activity: await readTaskActivity(db, actor, project, task),
    history: serialize(rows.slice(0, 25)),
    historyPage: page,
    hasMoreHistory: rows.length > 25,
  };
}
export type TaskView = Awaited<ReturnType<typeof getTask>>;

async function openMilestone(
  db: Database,
  projectId: string,
  id: string | null,
) {
  if (!id) return null;
  const milestone = await db.milestone.findFirst({ where: { id, projectId } });
  if (!milestone)
    throw new AccountError(400, "Choose a milestone from this project.");
  if (isClosed(milestone.status))
    throw new AccountError(
      409,
      "Tasks cannot be added or edited in a completed or cancelled milestone. Reopen the milestone explicitly first.",
    );
  return milestone;
}
function snapshot(task: Task, milestoneName: string | null) {
  return {
    title: task.title,
    description: task.description,
    priority: task.priority,
    dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
    estimatedHours: task.estimatedHours?.toString() ?? null,
    milestoneId: task.milestoneId,
    milestone: milestoneName,
    status: task.status,
    cancellationReason: task.cancellationReason,
  };
}
export async function saveTask(
  db: PrismaClient,
  headers: Headers,
  projectId: string,
  input: unknown,
  id?: string,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const { actor, project } = await authorizeProject(tx, headers, projectId);
      if (!isProjectManager(actor, project))
        throw new AccountError(
          403,
          "Only the designated project manager may manage tasks.",
        );
      if (isClosed(project.status))
        throw new AccountError(
          409,
          "Completed and cancelled projects are read-only.",
        );
      const previous = id
        ? await tx.task.findFirst({
            where: { id, projectId },
            include: {
              ...assignmentPeople,
              milestone: { select: { name: true, status: true } },
            },
          })
        : null;
      if (id && !previous) throw new AccountError(404, "Task not found.");
      if (previous && isTaskTerminal(previous.status))
        throw new AccountError(
          409,
          "Completed and Cancelled tasks are read-only. Reopen Completed work explicitly first.",
        );
      if (previous?.milestone && isClosed(previous.milestone.status))
        throw new AccountError(
          409,
          "Reopen the milestone explicitly before editing its tasks.",
        );
      const result = id
        ? updateTaskSchema.safeParse(input)
        : createTaskSchema.safeParse(input);
      if (!result.success)
        throw new AccountError(
          400,
          result.error.issues[0]?.message ?? "Check the task details.",
        );
      const data = result.data;
      if (data.version !== project.version)
        throw new AccountError(
          409,
          "This project changed. Refresh and try again.",
        );
      let task: Task;
      let action: Prisma.AdminActivityCreateInput["action"];
      let details: Prisma.InputJsonObject;
      if ("action" in data && data.action === "cancel") {
        if (!previous) throw new AccountError(404, "Task not found.");
        if (
          await tx.taskBlocker.count({
            where: { taskId: previous.id, status: "open" },
          })
        )
          throw new AccountError(
            409,
            "Resolve the open blocker with a recorded note before cancelling this task.",
          );
        if (
          await tx.task.count({
            where: {
              projectId,
              parentTaskId: previous.id,
              status: { in: [...unfinishedTaskStatuses] },
            },
          })
        )
          throw new AccountError(
            409,
            "Cancel open subtasks explicitly before cancelling their parent.",
          );
        await stopWorkSessions(
          tx,
          actor.id,
          { taskId: previous.id },
          `Task cancelled: ${data.reason}`,
        );
        task = await tx.task.update({
          where: { id: previous.id },
          data: {
            status: "cancelled",
            cancellationReason: data.reason,
            ...clearAssignment,
          },
        });
        await invalidateSubmission(
          tx,
          task.id,
          `Task cancelled: ${data.reason}`,
        );
        action = "task_cancelled";
        details = {
          name: task.title,
          previous: {
            ...assignmentSnapshot(previous),
            status: previous.status,
            cancellationReason: previous.cancellationReason,
          },
          next: {
            ...assignmentSnapshot(task),
            status: task.status,
            cancellationReason: task.cancellationReason,
          },
        };
      } else {
        let parent: Task | null = null;
        if ("parentTaskId" in data && data.parentTaskId) {
          parent = await tx.task.findFirst({
            where: { id: data.parentTaskId, projectId },
          });
          if (!parent)
            throw new AccountError(
              400,
              "Choose a parent task from this project.",
            );
          if (parent.parentTaskId)
            throw new AccountError(
              409,
              "Subtasks cannot have their own subtasks.",
            );
          if (isTaskTerminal(parent.status))
            throw new AccountError(
              409,
              "Completed or Cancelled parents cannot receive subtasks.",
            );
        }
        const milestoneId =
          data.milestoneId === undefined
            ? (previous?.milestoneId ?? parent?.milestoneId ?? null)
            : data.milestoneId;
        const milestone = await openMilestone(tx, projectId, milestoneId);
        const fields = {
          title: data.title,
          description: data.description,
          priority: data.priority,
          dueDate: data.dueDate ? new Date(`${data.dueDate}T00:00:00Z`) : null,
          estimatedHours: data.estimatedHours,
          milestoneId,
        };
        task = previous
          ? await tx.task.update({ where: { id: previous.id }, data: fields })
          : await tx.task.create({
              data: {
                ...fields,
                projectId,
                parentTaskId: parent?.id ?? null,
                creatorId: actor.id,
              },
            });
        const next = snapshot(task, milestone?.name ?? null);
        const before = previous
          ? snapshot(previous, previous.milestone?.name ?? null)
          : null;
        if (before && JSON.stringify(before) === JSON.stringify(next))
          return { id: task.id, projectId };
        action = previous
          ? "task_updated"
          : parent
            ? "subtask_created"
            : "task_created";
        details = {
          name: task.title,
          previous: before,
          next,
          ...(parent
            ? { parentTaskId: parent.id, parentTitle: parent.title }
            : {}),
        };
      }
      await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          projectId,
          taskId: task.id,
          milestoneId: task.milestoneId,
          action,
          details,
        },
      });
      await tx.project.update({
        where: { id: projectId, version: data.version },
        data: { version: { increment: 1 } },
      });
      return { id: task.id, projectId };
    },
    { timeout: 15000 },
  );
}

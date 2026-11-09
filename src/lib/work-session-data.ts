import type { PrismaClient, Prisma, User } from "../generated/prisma/client";
import type { Database } from "./authorization";
import { authorizeRequest } from "./authorization";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { primaryRole } from "./roles";
import { eligibleOperationalUser } from "./assignment-rules";
import { isClosed, isProjectManager } from "./project-rules";
import {
  mayViewAllTime,
  millisecondsBetween,
  overlappingWork,
  workDayBounds,
} from "./work-time-rules";
import { workClock } from "./work-clock";
const person = { id: true, name: true } as const;
const sessionInclude = {
  employee: { select: person },
  intervals: { orderBy: [{ startedAt: "asc" }, { id: "asc" }] },
  corrections: {
    orderBy: { revision: "desc" },
    include: { actor: { select: person } },
  },
  task: {
    include: {
      milestone: { select: { status: true } },
      project: {
        include: {
          members: { where: { removedAt: null }, select: { userId: true } },
        },
      },
    },
  },
} satisfies Prisma.WorkSessionInclude;
type RecordWithTime = Prisma.WorkSessionGetPayload<{
  include: typeof sessionInclude;
}>;
export function activeMilliseconds(
  s: {
    state: string;
    recordedMilliseconds: bigint;
    intervals: { startedAt: Date; endedAt: Date | null }[];
  },
  now: Date,
) {
  const open = s.intervals.find((i) => !i.endedAt);
  return (
    s.recordedMilliseconds +
    (s.state === "running" && open
      ? millisecondsBetween(open.startedAt, now)
      : 0n)
  );
}
function canSeeTask(user: User, s: RecordWithTime) {
  return (
    primaryRole(user) === "department_head" ||
    s.task.project.members.some((m) => m.userId === user.id)
  );
}
function sessionDto(s: RecordWithTime, now: Date, user: User) {
  const visible = canSeeTask(user, s),
    originalMilliseconds = activeMilliseconds(s, now);
  const working =
    !isClosed(s.task.project.status) &&
    (!s.task.milestone || !isClosed(s.task.milestone.status));
  const mine = s.employeeId === user.id;
  return {
    id: s.id,
    version: s.version,
    employee: s.employee,
    state: s.state,
    startedAt: s.startedAt.toISOString(),
    stoppedAt: s.stoppedAt?.toISOString() ?? null,
    stopReason: visible
      ? s.stopReason
      : s.stopReason
        ? "Session stopped; project details restricted."
        : null,
    originalMilliseconds: Number(originalMilliseconds),
    effectiveMilliseconds: Number(
      s.corrections[0]?.correctedMilliseconds ?? originalMilliseconds,
    ),
    recordedActiveSeconds: Math.floor(Number(originalMilliseconds) / 1000),
    taskId: visible ? s.taskId : null,
    projectId: visible ? s.task.projectId : null,
    taskTitle: visible ? s.task.title : "Restricted task",
    projectName: visible ? s.task.project.name : "Project access removed",
    taskPath: visible
      ? `/projects/${s.task.projectId}/tasks/${s.taskId}#work-timer`
      : null,
    canMutate:
      visible &&
      mine &&
      eligibleOperationalUser(user) &&
      working &&
      s.task.project.status !== "on_hold" &&
      s.task.status === "in_progress" &&
      s.task.assignmentStatus === "accepted" &&
      s.task.assigneeId === user.id &&
      !!s.task.reviewerId &&
      s.state !== "stopped",
    canCorrect:
      visible &&
      working &&
      s.state === "stopped" &&
      eligibleOperationalUser(user) &&
      (mine || isProjectManager(user, s.task.project)),
    corrections: s.corrections.map((c) => ({
      id: c.id,
      actor: visible
        ? c.actor
        : { id: "restricted", name: "Project management" },
      createdAt: c.createdAt.toISOString(),
      reason: visible
        ? c.reason
        : "Correction details require current project access.",
      previousMilliseconds: Number(c.previousMilliseconds),
      correctedMilliseconds: Number(c.correctedMilliseconds),
    })),
  };
}
export type WorkSessionView = ReturnType<typeof sessionDto>;
const pageNumber = (value: number) =>
  Math.max(1, Math.min(100000, Math.floor(value) || 1));
async function activeSession(db: Database, user: User, now: Date) {
  const active = await db.workSession.findFirst({
    where: { employeeId: user.id, state: { in: ["running", "paused"] } },
    include: sessionInclude,
  });
  return active ? sessionDto(active, now, user) : null;
}
export async function personalWorkTime(
  db: PrismaClient,
  headers: Headers,
  pageInput = 1,
) {
  return db.$transaction(
    async (tx) => {
      const user = await authorizeRequest(tx, headers),
        now = await workClock(tx),
        day = workDayBounds(now),
        page = pageNumber(pageInput);
      const active = await activeSession(tx, user, now);
      const history = await tx.workSession.findMany({
        where: { employeeId: user.id },
        include: sessionInclude,
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * 25,
        take: 26,
      });
      const overlapping = await tx.workSession.findMany({
        where: {
          employeeId: user.id,
          intervals: {
            some: {
              startedAt: { lt: day.end },
              OR: [{ endedAt: null }, { endedAt: { gt: day.start } }],
            },
          },
        },
        select: {
          state: true,
          recordedMilliseconds: true,
          intervals: { orderBy: [{ startedAt: "asc" }, { id: "asc" }] },
          corrections: {
            orderBy: { revision: "desc" },
            take: 1,
            select: { correctedMilliseconds: true },
          },
        },
      });
      const today = overlapping.reduce(
        (total, s) =>
          total +
          overlappingWork(
            s.intervals,
            s.corrections[0]?.correctedMilliseconds ??
              activeMilliseconds(s, now),
            day.start,
            day.end,
            now,
          ),
        0n,
      );
      return {
        serverNow: now.toISOString(),
        date: day.date,
        todayMilliseconds: Number(today),
        active,
        sessions: history.slice(0, 25).map((s) => sessionDto(s, now, user)),
        page,
        hasNext: history.length > 25,
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}
export type PersonalWorkTime = Awaited<ReturnType<typeof personalWorkTime>>;
export async function taskWorkTime(
  db: PrismaClient,
  headers: Headers,
  projectId: string,
  taskId: string,
  pageInput = 1,
) {
  return db.$transaction(
    async (tx) => {
      const { actor, project } = await authorizeProject(tx, headers, projectId),
        now = await workClock(tx),
        page = pageNumber(pageInput);
      const task = await tx.task.findFirst({
        where: { id: taskId, projectId },
        include: { milestone: { select: { status: true } } },
      });
      if (!task) throw new AccountError(404, "Task not found.");
      const all = mayViewAllTime(actor, project),
        where = { taskId, ...(all ? {} : { employeeId: actor.id }) };
      const history = await tx.workSession.findMany({
        where,
        include: sessionInclude,
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * 25,
        take: 26,
      });
      const totals = await tx.workSession.findMany({
        where,
        select: {
          state: true,
          recordedMilliseconds: true,
          intervals: {
            where: { endedAt: null },
            select: { startedAt: true, endedAt: true },
          },
          corrections: {
            orderBy: { revision: "desc" },
            take: 1,
            select: { correctedMilliseconds: true },
          },
        },
      });
      const totalMilliseconds = totals.reduce(
        (sum, s) =>
          sum +
          Number(
            s.corrections[0]?.correctedMilliseconds ??
              activeMilliseconds(s, now),
          ),
        0,
      );
      const active = await activeSession(tx, actor, now);
      const canStart =
        !(await tx.taskBlocker.count({ where: { taskId, status: "open" } })) &&
        eligibleOperationalUser(actor) &&
        task.assigneeId === actor.id &&
        task.assignmentStatus === "accepted" &&
        task.status === "in_progress" &&
        !isClosed(project.status) &&
        project.status !== "on_hold" &&
        (!task.milestone || !isClosed(task.milestone.status)) &&
        !!task.reviewerId;
      return {
        serverNow: now.toISOString(),
        active,
        sessions: history.slice(0, 25).map((s) => sessionDto(s, now, actor)),
        page,
        hasNext: history.length > 25,
        totalMilliseconds,
        allRecords: all,
        canStart,
        task: {
          id: taskId,
          projectId,
          title: task.title,
          version: project.version,
        },
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}
export type TaskWorkTime = Awaited<ReturnType<typeof taskWorkTime>>;

import type { PrismaClient } from "../generated/prisma/client";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { eligibleOperationalUser } from "./assignment-rules";
import { isClosed, isProjectManager } from "./project-rules";
import { eligibleMember } from "./assignments";
import { workTimeSchema } from "./work-time-validation";
import { closeRunningInterval } from "./work-session-control";
import { workClock } from "./work-clock";
export class ActiveWorkSessionError extends AccountError {
  constructor(readonly activeTaskPath: string) {
    super(
      409,
      "A Running or Paused session already exists. Open your active timer before starting another.",
    );
  }
}
export async function changeWorkSession(
  db: PrismaClient,
  headers: Headers,
  projectId: string,
  taskId: string,
  input: unknown,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const { actor, project } = await authorizeProject(tx, headers, projectId);
      const task = await tx.task.findFirst({
        where: { id: taskId, projectId },
        include: { milestone: { select: { status: true } } },
      });
      if (!task) throw new AccountError(404, "Task not found.");
      const parsed = workTimeSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the timer action.",
        );
      const data = parsed.data;
      if (data.action === "start") {
        const previous = await tx.workSession.findUnique({
          where: { startRequestId: data.requestId },
        });
        if (previous) {
          if (previous.employeeId !== actor.id || previous.taskId !== taskId)
            throw new AccountError(409, "This Start request cannot be reused.");
          return { id: previous.id };
        }
      }
      if (
        isClosed(project.status) ||
        (task.milestone && isClosed(task.milestone.status))
      )
        throw new AccountError(
          409,
          "Time changes require an open project and milestone.",
        );
      if (!eligibleOperationalUser(actor))
        throw new AccountError(
          403,
          "Employee or project Manager authority is required to change time records.",
        );
      const session =
        data.action !== "start"
          ? await tx.workSession.findFirst({
              where: { id: data.sessionId, taskId },
              include: {
                corrections: { orderBy: { revision: "desc" }, take: 1 },
              },
            })
          : null;
      if (data.action !== "start" && !session)
        throw new AccountError(404, "Work session not found.");
      if (data.action === "correct" && session) {
        if (
          session.employeeId !== actor.id &&
          !isProjectManager(actor, project)
        )
          throw new AccountError(
            403,
            "You may correct only your own stopped sessions, or sessions in projects you manage.",
          );
        if (session.state !== "stopped")
          throw new AccountError(409, "Stop the session before correcting it.");
        if (session.version !== data.version)
          throw new AccountError(
            409,
            "This session changed. Refresh before correcting it.",
          );
        const correctedMilliseconds = BigInt(data.correctedSeconds) * 1000n,
          previousMilliseconds =
            session.corrections[0]?.correctedMilliseconds ??
            session.recordedMilliseconds;
        if (correctedMilliseconds > session.recordedMilliseconds)
          throw new AccountError(
            400,
            "Corrections may reduce recorded time or restore it up to the original active duration. Additional unrecorded time cannot be added.",
          );
        if (correctedMilliseconds === previousMilliseconds)
          throw new AccountError(
            409,
            "This session already has that duration.",
          );
        const correction = await tx.timeCorrection.create({
          data: {
            workSessionId: session.id,
            actorId: actor.id,
            revision: session.version + 1,
            previousMilliseconds,
            correctedMilliseconds,
            reason: data.reason,
          },
        });
        await tx.workSession.update({
          where: { id: session.id },
          data: { version: { increment: 1 } },
        });
        await tx.adminActivity.create({
          data: {
            actorId: actor.id,
            subjectUserId: session.employeeId,
            projectId,
            taskId,
            workSessionId: session.id,
            action: "time_corrected",
            details: {
              name: task.title,
              correctionId: correction.id,
              reason: data.reason,
              previous: { effectiveMilliseconds: Number(previousMilliseconds) },
              next: { effectiveMilliseconds: Number(correctedMilliseconds) },
            },
          },
        });
        return { id: session.id };
      }
      if (session && session.employeeId !== actor.id)
        throw new AccountError(
          403,
          "Only the employee who owns this timer may pause, resume or stop it.",
        );
      if (task.assigneeId !== actor.id || task.assignmentStatus !== "accepted")
        throw new AccountError(
          403,
          "Only the current accepted assignee may operate this task timer.",
        );
      if (task.status !== "in_progress" || project.status === "on_hold")
        throw new AccountError(
          409,
          "Start Work first. Timers require an In Progress task and a project that is not On Hold.",
        );
      if (await tx.taskBlocker.count({ where: { taskId, status: "open" } }))
        throw new AccountError(
          409,
          "Resolve the open blocker before recording work. No timer restarts automatically.",
        );
      await eligibleMember(tx, projectId, actor.id);
      if (!task.reviewerId)
        throw new AccountError(
          409,
          "Ask the project Manager to resolve the missing reviewer before recording work.",
        );
      await eligibleMember(tx, projectId, task.reviewerId);
      const now = await workClock(tx);
      if (data.action === "start") {
        if (data.projectVersion !== project.version)
          throw new AccountError(
            409,
            "This project changed. Refresh before starting a timer.",
          );
        const active = await tx.workSession.findFirst({
          where: { employeeId: actor.id, state: { in: ["running", "paused"] } },
          select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (active)
          throw new ActiveWorkSessionError(
            `/projects/${active.task.projectId}/tasks/${active.taskId}#work-timer`,
          );
        const next = await tx.workSession.create({
          data: {
            taskId,
            employeeId: actor.id,
            startRequestId: data.requestId,
            startedAt: now,
            intervals: { create: { startedAt: now } },
          },
        });
        await tx.adminActivity.create({
          data: {
            actorId: actor.id,
            subjectUserId: actor.id,
            projectId,
            taskId,
            workSessionId: next.id,
            action: "work_session_started",
            details: {
              name: task.title,
              next: { timerState: "running", startedAt: now.toISOString() },
            },
          },
        });
        return { id: next.id };
      }
      if (!session) throw new AccountError(404, "Work session not found.");
      if (session.version !== data.version || session.state === "stopped")
        throw new AccountError(
          409,
          "This timer changed or has stopped. Refresh before retrying.",
        );
      if (
        (data.action === "pause" && session.state !== "running") ||
        (data.action === "resume" && session.state !== "paused")
      )
        throw new AccountError(409, "This timer is not in the required state.");
      const recordedMilliseconds =
        data.action === "resume"
          ? session.recordedMilliseconds
          : await closeRunningInterval(tx, session, now);
      if (data.action === "resume")
        await tx.workInterval.create({
          data: { workSessionId: session.id, startedAt: now },
        });
      const state =
        data.action === "pause"
          ? "paused"
          : data.action === "resume"
            ? "running"
            : "stopped";
      await tx.workSession.update({
        where: { id: session.id },
        data: {
          state,
          recordedMilliseconds,
          version: { increment: 1 },
          ...(state === "stopped"
            ? { stoppedAt: now, stopReason: "Stopped by employee." }
            : {}),
        },
      });
      await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          subjectUserId: actor.id,
          projectId,
          taskId,
          workSessionId: session.id,
          action:
            data.action === "pause"
              ? "work_session_paused"
              : data.action === "resume"
                ? "work_session_resumed"
                : "work_session_stopped",
          details: {
            name: task.title,
            previous: { timerState: session.state },
            next: {
              timerState: state,
              recordedMilliseconds: Number(recordedMilliseconds),
            },
            ...(state === "stopped" ? { reason: "Stopped by employee." } : {}),
          },
        },
      });
      return { id: session.id };
    },
    { timeout: 15000 },
  );
}

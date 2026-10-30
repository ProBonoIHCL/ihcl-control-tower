import type { Prisma } from "../generated/prisma/client";
import type { Database } from "./authorization";
import { millisecondsBetween } from "./work-time-rules";
import { AccountError } from "./access-error";
import { workClock } from "./work-clock";
export async function closeRunningInterval(
  db: Database,
  session: { id: string; recordedMilliseconds: bigint; state: string },
  now: Date,
) {
  if (session.state !== "running") return session.recordedMilliseconds;
  const interval = await db.workInterval.findFirst({
    where: { workSessionId: session.id, endedAt: null },
  });
  if (!interval)
    throw new AccountError(
      409,
      "This timer has no running interval. Refresh before continuing.",
    );
  const duration = millisecondsBetween(interval.startedAt, now);
  await db.workInterval.update({
    where: { id: interval.id },
    data: { endedAt: now },
  });
  return session.recordedMilliseconds + duration;
}
// The caller already owns the established transaction/advisory lock.
export async function stopWorkSessions(
  db: Database,
  actorId: string,
  where: Prisma.WorkSessionWhereInput,
  reason: string,
) {
  const sessions = await db.workSession.findMany({
    where: { AND: [where, { state: { in: ["running", "paused"] } }] },
    include: { task: { select: { projectId: true, title: true } } },
  });
  if (!sessions.length) return;
  const now = await workClock(db);
  for (const session of sessions) {
    const recordedMilliseconds = await closeRunningInterval(db, session, now);
    await db.workSession.update({
      where: { id: session.id },
      data: {
        state: "stopped",
        stoppedAt: now,
        stopReason: reason,
        recordedMilliseconds,
        version: { increment: 1 },
      },
    });
    await db.adminActivity.create({
      data: {
        actorId,
        subjectUserId: session.employeeId,
        projectId: session.task.projectId,
        taskId: session.taskId,
        workSessionId: session.id,
        action: "work_session_auto_stopped",
        details: {
          name: session.task.title,
          reason,
          previous: { timerState: session.state },
          next: {
            timerState: "stopped",
            recordedMilliseconds: Number(recordedMilliseconds),
            stoppedAt: now.toISOString(),
          },
        },
      },
    });
  }
}

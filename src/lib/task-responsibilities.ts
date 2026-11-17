import type { Database } from "./authorization";
import { AccountError } from "./access-error";
import { assignmentPeople, assignmentSnapshot } from "./assignment-data";
import { clearAssignment } from "./assignment-rules";
import { unfinishedTaskStatuses } from "./task-rules";
import { invalidateSubmission } from "./submissions";
import { stopWorkSessions } from "./work-session-control";
import {
  managerTransferDraft,
  notifyEvent,
  taskEventDrafts,
} from "./notifications";

export async function requireResponsibilitiesResolved(
  db: Database,
  userId: string,
  projectId?: string,
) {
  const rows = await db.task.findMany({
    where: {
      status: { in: [...unfinishedTaskStatuses] },
      ...(projectId ? { projectId } : {}),
      OR: [
        { assigneeId: userId },
        { reviewerId: userId },
        {
          blockers: {
            some: {
              status: "open",
              resolverId: userId,
              resolverUnavailableAt: null,
            },
          },
        },
      ],
    },
    select: { id: true, title: true },
    take: 4,
  });
  if (rows.length)
    throw new AccountError(
      409,
      projectId
        ? `Reassign or return these task responsibilities before removing this member: ${rows
            .slice(0, 3)
            .map((t) => t.title)
            .join(", ")}${rows.length > 3 ? " and others" : ""}.`
        : "This user has unresolved task assignments, reviews or blockers. Ask the project Managers to reassign or resolve them first, or use Emergency disable to revoke access immediately. Project details remain private.",
    );
}

// Called only inside the existing Administrator account transaction/lock.
// This narrow emergency action does not grant general operational edit access.
export async function emergencyResolveResponsibilities(
  db: Database,
  actorId: string,
  userId: string,
  reason: string,
  replacementManagerId?: string,
) {
  // Management-resolution notices are sent once all changes are in place, so
  // they reach each project's final Manager (possibly the replacement).
  const events: {
    activityId: string;
    action: string;
    projectId: string;
    taskId: string;
    title: string;
  }[] = [];
  const transfers: { activityId: string; projectId: string; name: string }[] =
    [];
  const blockers = await db.taskBlocker.findMany({
    where: { resolverId: userId, status: "open", resolverUnavailableAt: null },
    include: {
      task: { select: { projectId: true, title: true } },
      resolver: { select: { name: true } },
    },
  });
  for (const b of blockers) {
    await db.taskBlocker.update({
      where: { id: b.id },
      data: { resolverUnavailableAt: new Date() },
    });
    await db.project.update({
      where: { id: b.task.projectId },
      data: { version: { increment: 1 } },
    });
    const activity = await db.adminActivity.create({
      data: {
        actorId,
        projectId: b.task.projectId,
        taskId: b.taskId,
        action: "blocker_resolver_unavailable",
        details: {
          name: b.task.title,
          blockerId: b.id,
          resolverId: userId,
          resolverName: b.resolver.name,
          reason,
          emergency: true,
        },
      },
    });
    events.push({
      activityId: activity.id,
      action: "blocker_resolver_unavailable",
      projectId: b.task.projectId,
      taskId: b.taskId,
      title: b.task.title,
    });
  }
  const projects = await db.project.findMany({
    where: {
      managerId: userId,
      status: { in: ["planned", "active", "on_hold"] },
    },
  });
  if (projects.length) {
    const replacement = replacementManagerId
      ? await db.user.findFirst({
          where: {
            id: replacementManagerId,
            banned: false,
            role: "user",
            operationalRole: "manager",
          },
        })
      : null;
    if (!replacement || replacement.id === userId)
      throw new AccountError(
        409,
        "This user manages open projects. Choose a replacement Manager first.",
      );
    for (const p of projects) {
      await db.projectMembership.upsert({
        where: {
          projectId_userId: { projectId: p.id, userId: replacement.id },
        },
        create: { projectId: p.id, userId: replacement.id },
        update: { removedAt: null },
      });
      await db.project.update({
        where: { id: p.id },
        data: { managerId: replacement.id, version: { increment: 1 } },
      });
      const activity = await db.adminActivity.create({
        data: {
          actorId,
          projectId: p.id,
          subjectUserId: replacement.id,
          action: "project_manager_transferred",
          details: {
            previousManagerId: userId,
            managerId: replacement.id,
            managerName: replacement.name,
            reason,
            emergency: true,
          },
        },
      });
      transfers.push({
        activityId: activity.id,
        projectId: p.id,
        name: p.name,
      });
    }
  }
  const tasks = await db.task.findMany({
    where: {
      status: { in: [...unfinishedTaskStatuses] },
      assignmentStatus: { not: "unassigned" },
      OR: [{ assigneeId: userId }, { reviewerId: userId }],
    },
    include: assignmentPeople,
  });
  for (const task of tasks) {
    await stopWorkSessions(
      db,
      actorId,
      { taskId: task.id },
      `Emergency responsibility removal: ${reason}`,
    );
    const keepAssignee =
      task.assigneeId !== userId && task.assignmentStatus === "accepted";
    const next = await db.task.update({
      where: { id: task.id },
      data: keepAssignee
        ? { reviewerId: null }
        : { ...clearAssignment, status: "open" },
      include: assignmentPeople,
    });
    if (!keepAssignee)
      await invalidateSubmission(
        db,
        task.id,
        `Emergency assignee/reviewer removal: ${reason}`,
      );
    await db.project.update({
      where: { id: task.projectId },
      data: { version: { increment: 1 } },
    });
    const action = keepAssignee
      ? "reviewer_unavailable"
      : "assignment_returned";
    const activity = await db.adminActivity.create({
      data: {
        actorId,
        projectId: task.projectId,
        taskId: task.id,
        action,
        details: {
          name: task.title,
          previous: assignmentSnapshot(task),
          next: assignmentSnapshot(next),
          reason,
          emergency: true,
        },
      },
    });
    events.push({
      activityId: activity.id,
      action,
      projectId: task.projectId,
      taskId: task.id,
      title: task.title,
    });
  }
  if (!events.length && !transfers.length) return;
  const actor = await db.user.findUniqueOrThrow({
    where: { id: actorId },
    select: { name: true },
  });
  const projectIds = [
    ...new Set([...events, ...transfers].map((e) => e.projectId)),
  ];
  const finalProjects = new Map(
    (
      await db.project.findMany({
        where: { id: { in: projectIds } },
        select: { id: true, name: true, managerId: true },
      })
    ).map((p) => [p.id, p]),
  );
  for (const t of transfers) {
    const p = finalProjects.get(t.projectId)!;
    await notifyEvent(db, { activityId: t.activityId, actorId }, [
      managerTransferDraft(actor.name, p, p.managerId),
    ]);
  }
  for (const e of events) {
    const p = finalProjects.get(e.projectId)!;
    // The removed user never receives work they can no longer act on.
    if (p.managerId === userId) continue;
    await notifyEvent(
      db,
      { activityId: e.activityId, actorId },
      taskEventDrafts(e.action, actor.name, p, {
        id: e.taskId,
        title: e.title,
        assigneeId: null,
        reviewerId: null,
      }),
    );
  }
}

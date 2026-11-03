import type { Database } from "./authorization";
import { AccountError } from "./access-error";
import { assignmentPeople, assignmentSnapshot } from "./assignment-data";
import { clearAssignment } from "./assignment-rules";
import { unfinishedTaskStatuses } from "./task-rules";
import { invalidateSubmission } from "./submissions";
import { stopWorkSessions } from "./work-session-control";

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
    await db.adminActivity.create({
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
        "Choose an active replacement Manager for this user's open projects before emergency disabling. Provision one through account administration if needed.",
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
      await db.adminActivity.create({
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
    await db.adminActivity.create({
      data: {
        actorId,
        projectId: task.projectId,
        taskId: task.id,
        action: keepAssignee ? "reviewer_unavailable" : "assignment_returned",
        details: {
          name: task.title,
          previous: assignmentSnapshot(task),
          next: assignmentSnapshot(next),
          reason,
          emergency: true,
        },
      },
    });
  }
}

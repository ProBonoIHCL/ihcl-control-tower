import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { authorizeProject, serialize } from "./projects";
import { authorizeRequest, type Database } from "./authorization";
import { AccountError } from "./access-error";
import { isClosed, isProjectManager } from "./project-rules";
import { eligibleOperationalUser, clearAssignment } from "./assignment-rules";
import { assignmentPeople, assignmentSnapshot } from "./assignment-data";
import { assignmentSchema } from "./assignment-validation";
import { isTaskTerminal } from "./task-rules";
import { invalidateSubmission } from "./submissions";
import { stopWorkSessions } from "./work-session-control";
import { notifyEvent, taskEventDrafts } from "./notifications";
export async function assignmentCandidates(db: Database, projectId: string) {
  return db.user.findMany({
    where: {
      banned: false,
      role: "user",
      operationalRole: { in: ["employee", "manager"] },
      projectMemberships: { some: { projectId, removedAt: null } },
    },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}
export async function eligibleMember(
  db: Database,
  projectId: string,
  id: string,
) {
  const user = await db.user.findFirst({
    where: {
      id,
      banned: false,
      projectMemberships: { some: { projectId, removedAt: null } },
    },
  });
  if (!user || !eligibleOperationalUser(user))
    throw new AccountError(
      409,
      "Choose an active Employee or Manager who is a current member of this project.",
    );
  return user;
}
export async function changeAssignment(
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
        include: {
          ...assignmentPeople,
          milestone: { select: { status: true } },
        },
      });
      if (!task) throw new AccountError(404, "Task not found.");
      if (
        isTaskTerminal(task.status) ||
        isClosed(project.status) ||
        (task.milestone && isClosed(task.milestone.status))
      )
        throw new AccountError(
          409,
          "Assignments can change only on open tasks in open projects and milestones.",
        );
      const parsed = assignmentSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the assignment details.",
        );
      const data = parsed.data;
      if (data.action === "accept" || data.action === "reject") {
        if (actor.id !== task.assigneeId || !eligibleOperationalUser(actor))
          throw new AccountError(
            403,
            "Only the current assignee may acknowledge this assignment.",
          );
        if (task.assignmentStatus !== "pending_acceptance")
          throw new AccountError(
            409,
            "This assignment is no longer awaiting acknowledgement.",
          );
      } else if (!isProjectManager(actor, project))
        throw new AccountError(
          403,
          "Only the designated project Manager may manage assignments.",
        );
      if (data.version !== project.version)
        throw new AccountError(
          409,
          "This project changed. Refresh before retrying the assignment action.",
        );
      let update: Prisma.TaskUncheckedUpdateInput;
      let action: Prisma.AdminActivityCreateInput["action"];
      if (data.action === "assign") {
        if (await tx.taskBlocker.count({ where: { taskId, status: "open" } }))
          throw new AccountError(
            409,
            "Resolve the open blocker with a recorded note before reassigning this task.",
          );
        if (task.status !== "open" && !data.reason)
          throw new AccountError(
            400,
            "Give a reason for reassigning this task.",
          );
        const assignee = await eligibleMember(tx, projectId, data.assigneeId);
        const reviewer = await eligibleMember(
          tx,
          projectId,
          data.reviewerId ?? project.managerId,
        );
        if (assignee.id === reviewer.id)
          throw new AccountError(
            409,
            "The assignee and reviewer must be different people.",
          );
        await stopWorkSessions(
          tx,
          actor.id,
          { taskId },
          "Task reassigned; a new assignment requires acknowledgement.",
        );
        update = {
          assigneeId: assignee.id,
          reviewerId: reviewer.id,
          assignedById: actor.id,
          assignmentStatus: "pending_acceptance",
          assignedAt: new Date(),
          acknowledgedAt: null,
          rejectionReason: null,
          status: "open",
        };
        if (task.status !== "open")
          await invalidateSubmission(
            tx,
            taskId,
            `Active work reassigned: ${data.reason}`,
          );
        action =
          task.assignmentStatus === "unassigned"
            ? "task_assigned"
            : "task_reassigned";
      } else if (data.action === "reviewer") {
        if (task.assignmentStatus === "unassigned")
          throw new AccountError(
            409,
            "Assign the task before changing its reviewer.",
          );
        await eligibleMember(tx, projectId, data.reviewerId);
        await eligibleMember(tx, projectId, task.assigneeId!);
        if (data.reviewerId === task.assigneeId)
          throw new AccountError(
            409,
            "The assignee cannot review their own work.",
          );
        if (data.reviewerId === task.reviewerId) return { id: taskId };
        update = { reviewerId: data.reviewerId };
        action = "reviewer_changed";
      } else if (data.action === "return") {
        if (task.assignmentStatus !== "rejected")
          throw new AccountError(
            409,
            "Only rejected assignments can be returned to Unassigned through this action.",
          );
        // Scalar update used below for clearing all current assignment fields.
        update = clearAssignment;
        action = "assignment_returned";
      } else {
        await eligibleMember(tx, projectId, task.assigneeId!);
        if (!task.reviewerId)
          throw new AccountError(
            409,
            "Ask the project Manager to choose a reviewer.",
          );
        await eligibleMember(tx, projectId, task.reviewerId);
        update = {
          assignmentStatus: data.action === "accept" ? "accepted" : "rejected",
          acknowledgedAt: new Date(),
          rejectionReason: data.action === "reject" ? data.reason : null,
        };
        action =
          data.action === "accept"
            ? "assignment_accepted"
            : "assignment_rejected";
      }
      const next = await tx.task.update({
        where: { id: taskId },
        data: update,
        include: assignmentPeople,
      });
      const activity = await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          projectId,
          taskId,
          action,
          details: {
            name: task.title,
            previous: assignmentSnapshot(task),
            next: assignmentSnapshot(next),
            ...("reason" in data && data.reason ? { reason: data.reason } : {}),
          },
        },
      });
      await notifyEvent(
        tx,
        { activityId: activity.id, actorId: actor.id },
        taskEventDrafts(action, actor.name, project, next),
      );
      await tx.project.update({
        where: { id: projectId, version: data.version },
        data: { version: { increment: 1 } },
      });
      return { id: taskId };
    },
    { timeout: 15000 },
  );
}
export async function pendingAssignments(
  db: PrismaClient,
  headers: Headers,
  pageInput = 1,
) {
  const user = await authorizeRequest(db, headers);
  const page = Math.max(1, Math.min(100000, Math.floor(pageInput) || 1));
  const rows = await db.task.findMany({
    where: {
      assigneeId: user.id,
      assignmentStatus: "pending_acceptance",
      status: "open",
      project: {
        status: { in: ["planned", "active", "on_hold"] },
        members: { some: { userId: user.id, removedAt: null } },
      },
    },
    select: {
      id: true,
      title: true,
      projectId: true,
      priority: true,
      dueDate: true,
      assignedAt: true,
      assignedBy: { select: { name: true } },
      project: { select: { name: true, version: true } },
    },
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    skip: (page - 1) * 25,
    take: 26,
  });
  return {
    tasks: serialize(rows.slice(0, 25)),
    page,
    hasNext: rows.length > 25,
  };
}

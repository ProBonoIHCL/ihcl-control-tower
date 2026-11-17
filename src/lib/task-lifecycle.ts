import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { isClosed, isProjectManager } from "./project-rules";
import { isTaskTerminal, unfinishedTaskStatuses } from "./task-rules";
import { eligibleMember } from "./assignments";
import { clearAssignment } from "./assignment-rules";
import { lifecycleSchema } from "./lifecycle-validation";
import { assignmentSnapshot, assignmentPeople } from "./assignment-data";
import { stopWorkSessions } from "./work-session-control";
import { notifyEvent, taskEventDrafts } from "./notifications";

export async function changeLifecycle(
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
          parent: { select: { status: true } },
        },
      });
      if (!task) throw new AccountError(404, "Task not found.");
      const parsed = lifecycleSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the lifecycle action.",
        );
      const data = parsed.data;
      if (await tx.taskBlocker.count({ where: { taskId, status: "open" } }))
        throw new AccountError(
          409,
          "Resolve the open blocker before continuing task execution or review.",
        );
      if (
        isClosed(project.status) ||
        (task.milestone && isClosed(task.milestone.status))
      )
        throw new AccountError(
          409,
          "Reopen the milestone explicitly before changing its tasks. Completed and cancelled projects remain read-only.",
        );
      if (data.version !== project.version)
        throw new AccountError(
          409,
          "This project changed. Refresh before retrying the task action.",
        );
      let update: Prisma.TaskUncheckedUpdateInput = {};
      let action: Prisma.AdminActivityCreateInput["action"];
      const details: Record<string, Prisma.InputJsonValue> = {
        name: task.title,
        previous: {
          status: task.status,
          completedAt: task.completedAt?.toISOString() ?? null,
        },
      };
      if (data.action === "reopen") {
        if (!isProjectManager(actor, project))
          throw new AccountError(
            403,
            "Only the designated project Manager may reopen completed work.",
          );
        if (task.status !== "completed")
          throw new AccountError(409, "Only Completed tasks can be reopened.");
        if (task.parent && isTaskTerminal(task.parent.status))
          throw new AccountError(
            409,
            "Reopen the parent task first. Cancelled parents cannot be reopened.",
          );
        let eligible =
          task.assignmentStatus === "accepted" &&
          !!task.assigneeId &&
          !!task.reviewerId;
        if (eligible) {
          try {
            await eligibleMember(tx, projectId, task.assigneeId!);
            await eligibleMember(tx, projectId, task.reviewerId!);
          } catch (error) {
            if (error instanceof AccountError && error.status === 409)
              eligible = false;
            else throw error;
          }
        }
        update = {
          status: "open",
          completedAt: null,
          ...(!eligible ? clearAssignment : {}),
        };
        action = "task_reopened";
        details.reason = data.reason;
        details.previousAssignment = assignmentSnapshot(task);
      } else {
        if (isTaskTerminal(task.status))
          throw new AccountError(
            409,
            "Completed and cancelled tasks can't be changed.",
          );
        if (task.assignmentStatus !== "accepted" || !task.assigneeId)
          throw new AccountError(
            409,
            "Accept the current assignment before starting or submitting work.",
          );
        const reviewing =
          data.action === "approve" || data.action === "changes";
        if (
          reviewing
            ? actor.id !== task.reviewerId
            : actor.id !== task.assigneeId
        )
          throw new AccountError(
            403,
            reviewing
              ? "Only the reviewer can review this task."
              : "Only the assignee can work on this task.",
          );
        await eligibleMember(tx, projectId, task.assigneeId);
        if (!task.reviewerId)
          throw new AccountError(409, "Choose a reviewer before continuing.");
        await eligibleMember(tx, projectId, task.reviewerId);
        if (task.reviewerId === task.assigneeId)
          throw new AccountError(409, "You can't review your own work.");
        if (data.action === "start" || data.action === "resume") {
          if (
            task.status !==
            (data.action === "start" ? "open" : "changes_requested")
          )
            throw new AccountError(
              409,
              "This action isn't available for the task's current status.",
            );
          update = { status: "in_progress" };
          action = data.action === "start" ? "task_started" : "task_resumed";
        } else if (data.action === "progress") {
          if (task.status !== "in_progress")
            throw new AccountError(
              409,
              "Progress updates require In Progress work.",
            );
          // Existing immutable activity records already provide task, author, note and server time.
          details.note = data.note;
          action = "task_progress";
        } else if (data.action === "submit") {
          if (task.status !== "in_progress")
            throw new AccountError(
              409,
              "Only In Progress work can be submitted.",
            );
          const submission = await tx.taskSubmission.create({
            data: {
              taskId,
              authorId: actor.id,
              reviewerId: task.reviewerId,
              note: data.note,
              deliverableUrl: data.deliverableUrl,
            },
          });
          details.submissionId = submission.id;
          update = { status: "in_review" };
          action = "task_submitted";
        } else {
          if (task.status !== "in_review")
            throw new AccountError(
              409,
              "Only In Review work may receive a decision.",
            );
          const submission = await tx.taskSubmission.findFirst({
            where: { taskId, decision: null, invalidatedAt: null },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          });
          if (!submission || submission.id !== data.submissionId)
            throw new AccountError(
              409,
              "This submission is no longer the active review. Refresh before deciding.",
            );
          if (
            submission.authorId !== task.assigneeId ||
            submission.authorId === actor.id
          )
            throw new AccountError(409, "This submission can't be reviewed.");
          if (
            data.action === "approve" &&
            (await tx.task.count({
              where: {
                projectId,
                parentTaskId: taskId,
                status: { in: [...unfinishedTaskStatuses] },
              },
            }))
          )
            throw new AccountError(
              409,
              "Complete or cancel unfinished subtasks before approving their parent.",
            );
          const now = new Date();
          await tx.taskSubmission.update({
            where: { id: submission.id },
            data: {
              decision:
                data.action === "approve" ? "approved" : "changes_requested",
              reviewedById: actor.id,
              reviewedAt: now,
              reviewNote: data.note,
            },
          });
          update =
            data.action === "approve"
              ? { status: "completed", completedAt: now }
              : { status: "changes_requested" };
          details.submissionId = submission.id;
          action =
            data.action === "approve"
              ? "task_completed"
              : "task_changes_requested";
        }
      }
      const next = await tx.task.update({
        where: { id: taskId },
        data: update,
        include: assignmentPeople,
      });
      if (next.status !== "in_progress")
        await stopWorkSessions(
          tx,
          actor.id,
          { taskId },
          `Task lifecycle changed to ${next.status.replaceAll("_", " ")}.`,
        );
      details.next = {
        status: next.status,
        completedAt: next.completedAt?.toISOString() ?? null,
      };
      if (data.action === "reopen")
        details.nextAssignment = assignmentSnapshot(next);
      const activity = await tx.adminActivity.create({
        data: { actorId: actor.id, projectId, taskId, action, details },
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

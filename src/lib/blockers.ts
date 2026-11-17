import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { isClosed, isProjectManager } from "./project-rules";
import { eligibleMember } from "./assignments";
import { blockerSchema } from "./blocker-validation";
import { stopWorkSessions } from "./work-session-control";
import { blockerInclude, publicBlocker } from "./blocker-data";
import { workClock } from "./work-clock";
import { notifyEvent, taskEventDrafts } from "./notifications";

export async function changeBlocker(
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
      const parsed = blockerSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the blocker details.",
        );
      const data = parsed.data;
      const manager = isProjectManager(actor, project);
      if (
        isClosed(project.status) ||
        isClosed(task.status) ||
        (task.milestone && isClosed(task.milestone.status))
      )
        throw new AccountError(
          409,
          "Blocker changes require an open task, project and milestone.",
        );
      if (project.version !== data.version)
        throw new AccountError(
          409,
          "This project changed. Refresh before retrying the blocker action.",
        );
      const open = await tx.taskBlocker.findFirst({
        where: { taskId, status: "open" },
        include: blockerInclude,
      });
      const now = await workClock(tx);
      let blockerId: string;
      let resolverId: string | undefined;
      let action: Prisma.AdminActivityCreateInput["action"];
      let details: Prisma.InputJsonObject;
      if (data.action === "report") {
        if (!manager && actor.id !== task.assigneeId)
          throw new AccountError(
            403,
            "Only the accepted assignee or designated project Manager may report a blocker.",
          );
        if (
          task.status !== "in_progress" ||
          task.assignmentStatus !== "accepted" ||
          !task.assigneeId ||
          !task.reviewerId ||
          project.status === "on_hold"
        )
          throw new AccountError(
            409,
            "Blockers can be reported only on In Progress tasks that have a reviewer, in a project that isn't On Hold.",
          );
        await eligibleMember(tx, projectId, task.assigneeId);
        await eligibleMember(tx, projectId, task.reviewerId);
        if (open)
          throw new AccountError(
            409,
            "Resolve the existing blocker before reporting another.",
          );
        if (data.resolverId === task.assigneeId)
          throw new AccountError(
            409,
            "Choose a resolver other than the assignee.",
          );
        const resolver = await eligibleMember(tx, projectId, data.resolverId);
        const made = await tx.taskBlocker.create({
          data: {
            taskId,
            type: data.type,
            reason: data.reason,
            resolverId: resolver.id,
            reportedById: actor.id,
            reportedAt: now,
          },
        });
        await stopWorkSessions(
          tx,
          actor.id,
          { taskId },
          `Blocker reported: ${data.reason}`,
        );
        blockerId = made.id;
        resolverId = resolver.id;
        action = "blocker_reported";
        details = {
          name: task.title,
          reason: data.reason,
          type: data.type,
          resolverId: resolver.id,
          resolverName: resolver.name,
          onBehalf: actor.id !== task.assigneeId,
        };
      } else {
        if (!open || open.id !== data.blockerId)
          throw new AccountError(
            409,
            "This blocker is no longer open. Refresh before retrying.",
          );
        blockerId = open.id;
        if (data.action === "reassign") {
          if (!manager)
            throw new AccountError(
              403,
              "Only the designated project Manager may reassign a blocker.",
            );
          if (data.resolverId === task.assigneeId)
            throw new AccountError(
              409,
              "Choose a resolver other than the assignee.",
            );
          const resolver = await eligibleMember(tx, projectId, data.resolverId);
          if (
            resolver.id === open.resolverId &&
            publicBlocker(open, projectId).resolverEligible
          )
            throw new AccountError(409, "Choose a different resolver.");
          await tx.taskBlocker.update({
            where: { id: open.id },
            data: { resolverId: resolver.id, resolverUnavailableAt: null },
          });
          action = "blocker_resolver_changed";
          resolverId = resolver.id;
          details = {
            name: task.title,
            reason: data.reason,
            previous: {
              resolverId: open.resolverId,
              resolverName: open.resolver.name,
            },
            next: { resolverId: resolver.id, resolverName: resolver.name },
            managerOverride: true,
          };
        } else {
          if (!manager) {
            if (
              actor.id !== open.resolverId ||
              !publicBlocker(open, projectId).resolverEligible
            )
              throw new AccountError(
                403,
                "Only the resolver or the project Manager can resolve this blocker.",
              );
            if (
              task.assignmentStatus !== "accepted" ||
              !task.assigneeId ||
              !task.reviewerId
            )
              throw new AccountError(
                409,
                "The Manager needs to fix the assignment and reviewer first.",
              );
            await eligibleMember(tx, projectId, task.assigneeId);
            await eligibleMember(tx, projectId, task.reviewerId);
          }
          const override =
            manager &&
            (actor.id !== open.resolverId ||
              !publicBlocker(open, projectId).resolverEligible ||
              !task.assigneeId ||
              !task.reviewerId);
          if (override && !data.overrideReason)
            throw new AccountError(
              400,
              "Explain why the Manager is overriding this blocker.",
            );
          await tx.taskBlocker.update({
            where: { id: open.id },
            data: {
              status: "resolved",
              resolutionNote: data.note,
              resolvedById: actor.id,
              resolvedAt: now,
            },
          });
          action = "blocker_resolved";
          details = {
            name: task.title,
            note: data.note,
            managerOverride: override,
            ...(data.overrideReason ? { reason: data.overrideReason } : {}),
            resolverId: open.resolverId,
            resolverName: open.resolver.name,
          };
        }
      }
      const activity = await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          projectId,
          taskId,
          action,
          details: { ...details, blockerId },
        },
      });
      await notifyEvent(
        tx,
        { activityId: activity.id, actorId: actor.id },
        taskEventDrafts(action, actor.name, project, task, { resolverId }),
      );
      await tx.project.update({
        where: { id: projectId, version: data.version },
        data: { version: { increment: 1 } },
      });
      return { id: blockerId };
    },
    { timeout: 15000 },
  );
}

import type { PrismaClient } from "../generated/prisma/client";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { eligibleOperationalUser } from "./assignment-rules";
import { isClosed } from "./project-rules";
import { commentSchema } from "./comment-validation";
import { workClock } from "./work-clock";

export function mayComment(
  actor: Parameters<typeof eligibleOperationalUser>[0],
  project: { status: string },
  task: { status: string; milestone: { status: string } | null },
) {
  return (
    eligibleOperationalUser(actor) &&
    !isClosed(project.status) &&
    !isClosed(task.status) &&
    (!task.milestone || !isClosed(task.milestone.status))
  );
}
export async function postTaskComment(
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
      if (!eligibleOperationalUser(actor))
        throw new AccountError(
          403,
          "Only Employee or Manager project participants may comment.",
        );
      const parsed = commentSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the comment.",
        );
      const { text, requestId } = parsed.data;
      // Author-scoped idempotency survives a lost response, without trusting an author from the client.
      const previous = await tx.taskComment.findUnique({
        where: { authorId_requestId: { authorId: actor.id, requestId } },
      });
      if (previous) {
        if (previous.taskId !== taskId || previous.text !== text)
          throw new AccountError(
            409,
            "This comment request was already used for different content.",
          );
        return { id: previous.id };
      }
      if (!mayComment(actor, project, task))
        throw new AccountError(
          409,
          "Closed tasks, milestones and projects are read-only. Existing comments remain available.",
        );
      const comment = await tx.taskComment.create({
        data: {
          taskId,
          authorId: actor.id,
          requestId,
          text,
          createdAt: await workClock(tx),
        },
      });
      await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          projectId,
          taskId,
          commentId: comment.id,
          action: "task_commented",
          createdAt: comment.createdAt,
          details: { name: task.title },
        },
      });
      // Communication never updates task/project revision, ownership, blockers or work sessions.
      return { id: comment.id };
    },
    { timeout: 15000 },
  );
}

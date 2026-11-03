import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client";
import { authorizeProject } from "./projects";
import { AccountError } from "./access-error";
import { eligibleOperationalUser } from "./assignment-rules";
import { calendarDate } from "./project-validation";
import { isClosed } from "./project-rules";
export const planSchema = z
  .object({
    projectId: z.string().min(1).max(128),
    taskId: z.string().min(1).max(128),
    plannedDate: calendarDate.nullable(),
    version: z.number().int().nonnegative(),
    projectVersion: z.number().int().positive(),
  })
  .strict();
export async function saveTaskPlan(
  db: PrismaClient,
  headers: Headers,
  input: unknown,
) {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success)
    throw new AccountError(
      400,
      parsed.error.issues[0]?.message ?? "Check the planned date.",
    );
  const data = parsed.data;
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const { actor, project } = await authorizeProject(
        tx,
        headers,
        data.projectId,
      );
      const task = await tx.task.findFirst({
        where: { id: data.taskId, projectId: project.id },
        include: { milestone: { select: { status: true } } },
      });
      if (!task) throw new AccountError(404, "Task not found.");
      if (!eligibleOperationalUser(actor) || task.assigneeId !== actor.id)
        throw new AccountError(
          403,
          "Only the current assignee may plan this work.",
        );
      if (
        isClosed(project.status) ||
        isClosed(task.status) ||
        (task.milestone && isClosed(task.milestone.status)) ||
        !["pending_acceptance", "accepted"].includes(task.assignmentStatus)
      )
        throw new AccountError(
          409,
          "Only current, nonterminal assignments may be planned.",
        );
      const key = { employeeId: actor.id, taskId: task.id };
      const prior = await tx.taskPlan.findUnique({
        where: { employeeId_taskId: key },
      });
      if (
        project.version !== data.projectVersion ||
        (prior?.version ?? 0) !== data.version
      )
        throw new AccountError(
          409,
          "This work or plan changed. Refresh before retrying.",
        );
      if (data.plannedDate === null) {
        if (prior?.plannedDate)
          await tx.taskPlan.update({
            where: { id: prior.id },
            data: { plannedDate: null, version: { increment: 1 } },
          });
      } else if (prior) {
        if (prior.plannedDate?.toISOString().slice(0, 10) !== data.plannedDate)
          await tx.taskPlan.update({
            where: { id: prior.id },
            data: {
              plannedDate: new Date(data.plannedDate + "T00:00:00Z"),
              version: { increment: 1 },
            },
          });
      } else
        await tx.taskPlan.create({
          data: {
            ...key,
            plannedDate: new Date(data.plannedDate + "T00:00:00Z"),
          },
        });
      return { taskId: task.id };
    },
    { timeout: 15000 },
  );
}

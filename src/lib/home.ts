import type { PrismaClient } from "../generated/prisma/client";
import { authorizeRequest } from "./authorization";
import { myWork } from "./my-work";
import { scope, serialize } from "./projects";
import { taskCompletion } from "./report-rules";
import { workflowActions } from "./task-activity";
import { taskActionLabels } from "./task-rules";
import { organizationTimeZone } from "./project-rules";

/**
 * Read-only Home dashboard. Personal work comes from My Work; projects use the
 * existing project scope; activity is limited to workflow events on tasks the
 * user is assigned to or reviewing in projects they can already open.
 */
export async function homeOverview(db: PrismaClient, headers: Headers) {
  const work = await myWork(db, headers);
  const user = await authorizeRequest(db, headers);
  const projectScope = { AND: [scope(user), { status: "active" as const }] };
  const [projects, activeProjects, activity] = await Promise.all([
    db.project.findMany({
      where: projectScope,
      select: { id: true, name: true, targetDate: true },
      orderBy: [{ targetDate: "asc" }, { id: "asc" }],
      take: 3,
    }),
    db.project.count({ where: projectScope }),
    db.adminActivity.findMany({
      where: {
        action: { in: [...workflowActions] },
        task: {
          project: scope(user),
          OR: [{ assigneeId: user.id }, { reviewerId: user.id }],
        },
      },
      select: {
        id: true,
        action: true,
        createdAt: true,
        actor: { select: { id: true, name: true } },
        task: { select: { id: true, title: true, projectId: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 5,
    }),
  ]);
  // Same rule as Reports: leaf tasks only, cancelled work excluded.
  const tasks = projects.length
    ? await db.task.findMany({
        where: { projectId: { in: projects.map((p) => p.id) } },
        select: { id: true, projectId: true, parentTaskId: true, status: true },
      })
    : [];
  const parents = new Set(tasks.map((t) => t.parentTaskId).filter(Boolean));
  const leaves = tasks.filter(
    (t) => !parents.has(t.id) && t.status !== "cancelled",
  );
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: organizationTimeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date(work.time.serverNow)),
  );
  return {
    work,
    greeting:
      hour < 12
        ? "Good morning"
        : hour < 17
          ? "Good afternoon"
          : "Good evening",
    projects: serialize(
      projects.map((p) => {
        const own = leaves.filter((t) => t.projectId === p.id);
        return {
          ...p,
          completion: taskCompletion(
            own.filter((t) => t.status === "completed").length,
            own.length,
          ),
        };
      }),
    ),
    activeProjects,
    activity: serialize(
      activity.map((a) => ({
        id: a.id,
        label: taskActionLabels[a.action] ?? a.action,
        createdAt: a.createdAt,
        actor: a.actor.id === user.id ? "You" : a.actor.name,
        task: a.task,
      })),
    ),
  };
}
export type HomeOverview = Awaited<ReturnType<typeof homeOverview>>;

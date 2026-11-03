import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { authorizeRequest } from "./authorization";
import { pendingAssignments } from "./assignments";
import { assignmentPeople } from "./assignment-data";
import { taskActionOwner, eligibleOperationalUser } from "./assignment-rules";
import { serialize } from "./projects";
import { personalWorkTime } from "./work-session-data";
import { openBlockers, withBlocker } from "./blocker-data";

export async function myWork(
  db: PrismaClient,
  headers: Headers,
  raw: Record<string, string | undefined> = {},
) {
  const user = await authorizeRequest(db, headers);
  const pending = await pendingAssignments(db, headers, Number(raw.page) || 1);
  const definitions = [
    { key: "ready", title: "Ready to Start", status: "open" },
    { key: "progress", title: "In Progress", status: "in_progress" },
    { key: "changes", title: "Changes Requested", status: "changes_requested" },
    { key: "review", title: "Awaiting Review", status: "in_review" },
  ] as const;
  const groups = [];
  for (const definition of definitions) {
    const page = Math.max(
      1,
      Math.min(100000, Math.floor(Number(raw[definition.key + "Page"])) || 1),
    );
    const where: Prisma.TaskWhereInput = {
      status: definition.status,
      assignmentStatus: "accepted",
      ...(definition.key === "review"
        ? { reviewerId: user.id }
        : { assigneeId: user.id }),
      project: {
        status: { in: ["planned", "active", "on_hold"] },
        members: { some: { userId: user.id, removedAt: null } },
      },
    };
    const rows = eligibleOperationalUser(user)
      ? await db.task.findMany({
          where,
          select: {
            id: true,
            title: true,
            projectId: true,
            status: true,
            assignmentStatus: true,
            assigneeId: true,
            reviewerId: true,
            priority: true,
            dueDate: true,
            ...assignmentPeople,
            ...openBlockers,
            project: {
              select: {
                name: true,
                version: true,
                status: true,
                manager: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }],
          skip: (page - 1) * 25,
          take: 26,
        })
      : [];
    groups.push({
      ...definition,
      page,
      hasNext: rows.length > 25,
      tasks: serialize(
        rows.slice(0, 25).map((t) => ({
          ...withBlocker(t),
          actionOwner: taskActionOwner(withBlocker(t), t.project.manager),
        })),
      ),
    });
  }
  // Small-department queue: filter effective ownership before paginating, including
  // unavailable-resolver and invalid-assignment management fallback.
  const blockedRows = eligibleOperationalUser(user)
    ? await db.task.findMany({
        where: {
          blockers: { some: { status: "open" } },
          project: {
            status: { in: ["planned", "active", "on_hold"] },
            members: { some: { userId: user.id, removedAt: null } },
          },
          OR: [
            { assigneeId: user.id },
            { blockers: { some: { status: "open", resolverId: user.id } } },
            { project: { managerId: user.id } },
          ],
        },
        select: {
          id: true,
          title: true,
          projectId: true,
          status: true,
          assignmentStatus: true,
          assigneeId: true,
          reviewerId: true,
          ...assignmentPeople,
          ...openBlockers,
          project: {
            select: {
              name: true,
              version: true,
              manager: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      })
    : [];
  const blocked = blockedRows.map((t) => ({
    ...withBlocker(t),
    actionOwner: taskActionOwner(withBlocker(t), t.project.manager),
  }));
  const blockerGroups = [
    {
      key: "waitingMe",
      title: "Waiting on Me",
      rows: blocked.filter((t) => t.actionOwner?.id === user.id),
    },
    {
      key: "waitingOthers",
      title: "Waiting on Others",
      rows: blocked.filter(
        (t) => t.assigneeId === user.id && t.actionOwner?.id !== user.id,
      ),
    },
  ].map((g) => {
    const page = Math.max(
      1,
      Math.min(100000, Math.floor(Number(raw[g.key + "Page"])) || 1),
    );
    return {
      key: g.key,
      title: g.title,
      page,
      hasNext: g.rows.length > page * 25,
      tasks: serialize(g.rows.slice((page - 1) * 25, page * 25)),
    };
  });
  return {
    ...pending,
    groups,
    blockerGroups,
    time: await personalWorkTime(db, headers, Number(raw.timePage) || 1),
  };
}

import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { authorizeRequest } from "./authorization";
import { assignmentPeople } from "./assignment-data";
import { taskActionOwner, eligibleOperationalUser } from "./assignment-rules";
import { serialize } from "./projects";
import { personalWorkTime } from "./work-session-data";
import { openBlockers, withBlocker } from "./blocker-data";
import { localCalendarDate } from "./project-rules";
import { workClock } from "./work-clock";
import {
  attentionReason,
  compareAttention,
  dueWindow,
} from "./workspace-rules";
const select = {
  id: true,
  title: true,
  projectId: true,
  status: true,
  assignmentStatus: true,
  assigneeId: true,
  reviewerId: true,
  priority: true,
  dueDate: true,
  assignedAt: true,
  acknowledgedAt: true,
  ...assignmentPeople,
  ...openBlockers,
  milestone: { select: { status: true } },
  submissions: {
    where: { decision: null, invalidatedAt: null },
    take: 1,
    select: { id: true, createdAt: true },
  },
  project: {
    select: {
      name: true,
      version: true,
      status: true,
      managerId: true,
      manager: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.TaskSelect;
function workspaceItem(
  row: Prisma.TaskGetPayload<{ select: typeof select }> & {
    plans: { plannedDate: Date | null; version: number }[];
  },
  userId: string,
  today: string,
) {
  const { plans, submissions, ...base } = withBlocker(row);
  const actionOwner = taskActionOwner(base, base.project.manager);
  const mine =
    row.assigneeId === userId &&
    ["accepted", "pending_acceptance"].includes(row.assignmentStatus);
  return {
    ...base,
    actionOwner,
    mine,
    reason: attentionReason(base, userId),
    overdue: dueWindow(row.dueDate, today) === "overdue",
    deadlineLabel: dueWindow(row.dueDate, today),
    waitingSince:
      base.blocker?.reportedAt ??
      (row.status === "in_review" ? (submissions[0]?.createdAt ?? null) : null),
    planVersion: mine ? (plans[0]?.version ?? 0) : 0,
    plan:
      mine && plans[0]?.plannedDate
        ? { plannedDate: plans[0].plannedDate, version: plans[0].version }
        : null,
  };
}
export async function myWork(
  db: PrismaClient,
  headers: Headers,
  raw: Record<string, string | undefined> = {},
) {
  const workspace = await db.$transaction(
    async (tx) => {
      const user = await authorizeRequest(tx, headers),
        now = await workClock(tx),
        today = localCalendarDate(now);
      const items: ReturnType<typeof workspaceItem>[] = [];
      if (eligibleOperationalUser(user)) {
        let cursor: string | undefined;
        // Exact department-sized counts; bounded keyset batches and no per-task queries.
        for (;;) {
          const rows = await tx.task.findMany({
            where: {
              ...(cursor ? { id: { gt: cursor } } : {}),
              status: { notIn: ["completed", "cancelled"] },
              project: {
                status: { notIn: ["completed", "cancelled"] },
                members: { some: { userId: user.id, removedAt: null } },
              },
              OR: [
                { assigneeId: user.id },
                { reviewerId: user.id },
                { blockers: { some: { status: "open", resolverId: user.id } } },
                ...(user.operationalRole === "manager"
                  ? [{ project: { managerId: user.id } }]
                  : []),
              ],
            },
            select: {
              ...select,
              plans: {
                where: { employeeId: user.id },
                take: 1,
                select: { plannedDate: true, version: true },
              },
            },
            orderBy: { id: "asc" },
            take: 200,
          });
          for (const row of rows)
            items.push(workspaceItem(row, user.id, today));
          if (rows.length < 200) break;
          cursor = rows[rows.length - 1].id;
        }
      }
      items.sort((a, b) => compareAttention(a, b, today));
      const assigned = items.filter((t) => t.mine),
        needs = items.filter((t) => t.actionOwner?.id === user.id);
      const waiting = assigned.filter(
        (t) => t.actionOwner && t.actionOwner.id !== user.id,
      );
      const due = assigned.filter((t) => t.deadlineLabel !== null);
      const active = assigned.filter((t) => t.assignmentStatus === "accepted");
      const q = (raw.q ?? "").trim().slice(0, 160).toLocaleLowerCase();
      const statuses = [
        "open",
        "in_progress",
        "changes_requested",
        "in_review",
      ];
      const filtered = active.filter(
        (t) =>
          (!q ||
            `${t.title} ${t.project.name}`.toLocaleLowerCase().includes(q)) &&
          (!statuses.includes(raw.status ?? "") || t.status === raw.status),
      );
      const page = <T>(rows: T[], key: string) => {
        const pages = Math.max(1, Math.ceil(rows.length / 25));
        const number = Math.max(
          1,
          Math.min(pages, Math.floor(Number(raw[key])) || 1),
        );
        return {
          tasks: serialize(rows.slice((number - 1) * 25, number * 25)),
          page: number,
          pages,
          hasNext: number < pages,
          total: rows.length,
        };
      };
      const planned = assigned
        .filter((t) => t.plan)
        .sort(
          (a, b) =>
            a.plan!.plannedDate.valueOf() - b.plan!.plannedDate.valueOf() ||
            a.id.localeCompare(b.id),
        );
      const sections = {
        needs: page(needs, "actionPage"),
        active: page(filtered, "activePage"),
        waiting: page(waiting, "waitingPage"),
        deadlines: page(due, "duePage"),
        today: page(
          planned.filter(
            (t) => t.plan!.plannedDate.toISOString().slice(0, 10) === today,
          ),
          "planPage",
        ),
        upcoming: page(
          planned.filter(
            (t) => t.plan!.plannedDate.toISOString().slice(0, 10) !== today,
          ),
          "upcomingPage",
        ),
      };
      // Keep bounded M06-M09 API fields for existing callers, sourced from the same rows.
      const pending = page(
        assigned.filter((t) => t.assignmentStatus === "pending_acceptance"),
        "page",
      );
      const groups = (
        [
          { key: "ready", title: "Ready to Start", status: "open" },
          { key: "progress", title: "In Progress", status: "in_progress" },
          {
            key: "changes",
            title: "Changes Requested",
            status: "changes_requested",
          },
          { key: "review", title: "Awaiting Review", status: "in_review" },
        ] as const
      ).map((g) => ({
        ...g,
        ...page(
          items.filter(
            (t) =>
              t.assignmentStatus === "accepted" &&
              t.status === g.status &&
              (g.key === "review"
                ? t.reviewerId === user.id
                : t.assigneeId === user.id),
          ),
          g.key + "Page",
        ),
      }));
      const blockerGroups = [
        {
          key: "waitingMe",
          title: "Waiting on Me",
          rows: needs.filter((t) => t.blocker),
        },
        {
          key: "waitingOthers",
          title: "Waiting on Others",
          rows: waiting.filter((t) => t.blocker),
        },
      ].map((g) => ({
        key: g.key,
        title: g.title,
        ...page(g.rows, g.key + "Page"),
      }));
      return {
        ...pending,
        groups,
        blockerGroups,
        sections,
        today,
        userId: user.id,
        name: user.name,
        counts: {
          needs: needs.length,
          dueSoon: assigned.filter(
            (t) => t.deadlineLabel === "today" || t.deadlineLabel === "soon",
          ).length,
          waiting: waiting.length,
        },
        filters: {
          q: raw.q?.slice(0, 160) ?? "",
          status: statuses.includes(raw.status ?? "") ? raw.status! : "",
        },
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 30000 },
  );
  return {
    ...workspace,
    time: await personalWorkTime(db, headers, Number(raw.timePage) || 1),
  };
}
export type Workspace = Awaited<ReturnType<typeof myWork>>;

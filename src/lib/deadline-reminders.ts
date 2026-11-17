import type { PrismaClient } from "../generated/prisma/client";
import { actionOwnerId } from "./assignment-rules";
import { blockerInclude, withBlocker } from "./blocker-data";
import { createNotifications, type NotificationDraft } from "./notifications";
import { formatCalendarDate, localCalendarDate } from "./project-rules";
import { workClock } from "./work-clock";

/** Due Soon starts two organization calendar days before the due date. */
export const DUE_SOON_DAYS = 2;
/**
 * Overdue reminders are only created for tasks that became overdue within this
 * many days, so a first run (or a missed week) never floods inboxes with
 * reminders about long-stale historical deadlines.
 */
export const OVERDUE_LOOKBACK_DAYS = 7;

export type ReminderKind = "due_soon" | "overdue";

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Which reminder, if any, a due date earns on an organization calendar day. */
export function reminderKind(
  dueDate: string,
  today: string,
): ReminderKind | null {
  const due = dueDate.slice(0, 10);
  if (due >= today && due <= shiftDate(today, DUE_SOON_DAYS)) return "due_soon";
  if (due < today && due >= shiftDate(today, -OVERDUE_LOOKBACK_DAYS))
    return "overdue";
  return null;
}

/** Stable per task, recipient, deadline and reminder type. */
export function reminderKey(
  kind: ReminderKind,
  taskId: string,
  dueDate: string,
  recipientId: string,
) {
  return `deadline:${kind}:${taskId}:${dueDate.slice(0, 10)}:${recipientId}`;
}

type Owner = "assignee" | "reviewer" | "resolver" | "manager";

/** Wording for one reminder. Visibility reminders never claim the next action. */
export function reminderText(
  kind: ReminderKind,
  task: { title: string; dueDate: string; projectName: string },
  today: string,
  audience: { owner: Owner } | { waitingOn: string },
) {
  const due = task.dueDate.slice(0, 10);
  const when =
    kind === "overdue"
      ? `was due ${formatCalendarDate(due)}`
      : due === today
        ? "is due today"
        : `is due ${formatCalendarDate(due)}`;
  const title =
    kind === "overdue"
      ? "Task overdue"
      : due === today
        ? "Task due today"
        : "Task due soon";
  const lead = `“${task.title}” in ${task.projectName} ${when}.`;
  const next =
    "waitingOn" in audience
      ? ` The next action is with ${audience.waitingOn}.`
      : {
          assignee: " The next action is yours.",
          reviewer: " It is waiting for your review.",
          resolver: " It is waiting on the blocker you are resolving.",
          manager: " It needs a Manager decision.",
        }[audience.owner];
  return { title, message: lead + next };
}

/**
 * Create any missing due-soon and overdue reminders for the current
 * organization calendar day. Idempotent: repeated or concurrent runs meet the
 * unique dedupe key. Recipients come from the authoritative next-action rule.
 */
export async function generateDeadlineReminders(db: PrismaClient, now?: Date) {
  const today = localCalendarDate(now ?? (await workClock(db)));
  const from = shiftDate(today, -OVERDUE_LOOKBACK_DAYS);
  const to = shiftDate(today, DUE_SOON_DAYS);
  let cursor: string | undefined;
  let considered = 0;
  let created = 0;
  for (;;) {
    const rows = await db.task.findMany({
      where: {
        ...(cursor ? { id: { gt: cursor } } : {}),
        status: { notIn: ["completed", "cancelled"] },
        dueDate: {
          gte: new Date(`${from}T00:00:00Z`),
          lte: new Date(`${to}T00:00:00Z`),
        },
        project: { status: { notIn: ["completed", "cancelled"] } },
      },
      select: {
        id: true,
        title: true,
        projectId: true,
        dueDate: true,
        status: true,
        assignmentStatus: true,
        assigneeId: true,
        reviewerId: true,
        assignee: { select: { id: true, name: true } },
        reviewer: { select: { id: true, name: true } },
        project: {
          select: {
            name: true,
            managerId: true,
            manager: { select: { id: true, name: true } },
          },
        },
        blockers: {
          where: { status: "open" },
          include: blockerInclude,
          take: 1,
        },
      },
      orderBy: { id: "asc" },
      take: 200,
    });
    if (!rows.length) break;
    cursor = rows.at(-1)!.id;
    const drafts: (NotificationDraft & {
      recipientId: string;
      dedupeKey: string;
    })[] = [];
    for (const row of rows) {
      const due = row.dueDate!.toISOString().slice(0, 10);
      const kind = reminderKind(due, today);
      if (!kind) continue;
      considered++;
      const task = withBlocker(row);
      const ownerId = actionOwnerId(task, row.project.managerId);
      if (!ownerId) continue;
      const owner: Owner =
        ownerId === row.project.managerId
          ? "manager"
          : task.blocker && ownerId === task.blocker.resolver.id
            ? "resolver"
            : ownerId === row.reviewerId && row.status === "in_review"
              ? "reviewer"
              : "assignee";
      const info = {
        title: row.title,
        dueDate: due,
        projectName: row.project.name,
      };
      const base = {
        projectId: row.projectId,
        taskId: row.id,
        type:
          kind === "overdue"
            ? ("deadline_overdue" as const)
            : ("deadline_due_soon" as const),
      };
      drafts.push({
        ...base,
        ...reminderText(kind, info, today, { owner }),
        recipientId: ownerId,
        dedupeKey: reminderKey(kind, row.id, due, ownerId),
      });
      // The accountable assignee keeps deadline visibility while someone else
      // holds the next action (review, blocker or Manager decision).
      if (
        row.assigneeId &&
        row.assigneeId !== ownerId &&
        row.assignmentStatus === "accepted"
      ) {
        const waitingOn =
          owner === "manager"
            ? `the project Manager (${row.project.manager.name})`
            : owner === "resolver"
              ? `the blocker resolver (${task.blocker!.resolver.name})`
              : `the reviewer (${row.reviewer?.name ?? "not assigned"})`;
        drafts.push({
          ...base,
          ...reminderText(kind, info, today, { waitingOn }),
          recipientId: row.assigneeId,
          dedupeKey: reminderKey(kind, row.id, due, row.assigneeId),
        });
      }
    }
    if (drafts.length) {
      const active = new Set(
        (
          await db.user.findMany({
            where: {
              id: { in: [...new Set(drafts.map((d) => d.recipientId))] },
              banned: false,
            },
            select: { id: true },
          })
        ).map((u) => u.id),
      );
      created += await createNotifications(
        db,
        drafts.filter((d) => active.has(d.recipientId)),
      );
    }
    if (rows.length < 200) break;
  }
  return { date: today, considered, created };
}

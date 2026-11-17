import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client";
import { authorizeRequest, type Database } from "./authorization";
import { AccountError } from "./access-error";
import { scope, serialize } from "./projects";

export const inboxFilters = ["all", "unread"] as const;
export type InboxFilter = (typeof inboxFilters)[number];
const PAGE = 25;

export function unreadCount(db: Database, userId: string) {
  return db.notification.count({
    where: { recipientId: userId, readAt: null },
  });
}

/**
 * The signed-in user's own notifications, newest first. Every request re-reads
 * the user (disabled accounts are rejected) and re-checks current project
 * access: possessing a notification never reveals details of, or links to, a
 * project the user can no longer open.
 */
export async function listNotifications(
  db: PrismaClient,
  headers: Headers,
  raw: { filter?: string; page?: string } = {},
) {
  const user = await authorizeRequest(db, headers);
  const filter: InboxFilter = inboxFilters.includes(raw.filter as InboxFilter)
    ? (raw.filter as InboxFilter)
    : "all";
  const where = {
    recipientId: user.id,
    ...(filter === "unread" ? { readAt: null } : {}),
  };
  const [total, unread] = await Promise.all([
    db.notification.count({ where }),
    unreadCount(db, user.id),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(
    pages,
    Math.max(1, Math.min(100000, Math.floor(Number(raw.page)) || 1)),
  );
  const rows = await db.notification.findMany({
    where,
    select: {
      id: true,
      type: true,
      title: true,
      message: true,
      projectId: true,
      taskId: true,
      createdAt: true,
      readAt: true,
      project: { select: { name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE,
    take: PAGE,
  });
  const projectIds = [
    ...new Set(rows.map((r) => r.projectId).filter(Boolean)),
  ] as string[];
  const accessible = new Set(
    projectIds.length
      ? (
          await db.project.findMany({
            where: { AND: [{ id: { in: projectIds } }, scope(user)] },
            select: { id: true },
          })
        ).map((p) => p.id)
      : [],
  );
  return {
    filter,
    page,
    pages,
    total,
    unread,
    notifications: serialize(
      rows.map((r) => {
        const allowed = !r.projectId || accessible.has(r.projectId);
        return {
          id: r.id,
          type: r.type,
          createdAt: r.createdAt,
          readAt: r.readAt,
          available: allowed,
          title: allowed ? r.title : "Notification unavailable",
          message: allowed
            ? r.message
            : "You no longer have access to this project.",
          context: allowed ? (r.project?.name ?? null) : null,
          href: !allowed
            ? null
            : r.taskId
              ? `/projects/${r.projectId}/tasks/${r.taskId}`
              : r.projectId
                ? `/projects/${r.projectId}`
                : null,
        };
      }),
    ),
  };
}
export type Inbox = Awaited<ReturnType<typeof listNotifications>>;

const changeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["read", "unread"]),
    id: z.string().min(1).max(64),
  }),
  z.object({ action: z.literal("read_all") }),
]);

/** Read-state changes only. Never touches any workflow record. */
export async function changeNotification(
  db: PrismaClient,
  headers: Headers,
  input: unknown,
) {
  const user = await authorizeRequest(db, headers);
  const parsed = changeSchema.safeParse(input);
  if (!parsed.success) throw new AccountError(400, "Invalid request.");
  const data = parsed.data;
  if (data.action === "read_all") {
    const { count } = await db.notification.updateMany({
      where: { recipientId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: count, unread: 0 };
  }
  // Scoped to the recipient: another user's id behaves exactly like a missing one.
  const { count } = await db.notification.updateMany({
    where: {
      id: data.id,
      recipientId: user.id,
      ...(data.action === "read" ? { readAt: null } : {}),
    },
    data: { readAt: data.action === "read" ? new Date() : null },
  });
  if (
    !count &&
    !(await db.notification.count({
      where: { id: data.id, recipientId: user.id },
    }))
  )
    throw new AccountError(404, "Notification not found.");
  return { updated: count, unread: await unreadCount(db, user.id) };
}

export async function notificationCount(db: PrismaClient, headers: Headers) {
  const user = await authorizeRequest(db, headers);
  return { unread: await unreadCount(db, user.id) };
}

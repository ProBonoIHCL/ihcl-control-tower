"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ArrowRightLeft,
  BellOff,
  CalendarClock,
  CalendarX2,
  CircleCheckBig,
  ClipboardList,
  FolderKanban,
  OctagonAlert,
  Repeat,
  RotateCcw,
  Send,
  ShieldCheck,
  TriangleAlert,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type { Inbox } from "@/lib/inbox";
import { organizationTimeZone } from "@/lib/project-rules";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { announceNotificationsChanged } from "./notification-bell";

type Item = Inbox["notifications"][number];
const icons: Record<string, { icon: LucideIcon; tone: string }> = {
  task_assigned: { icon: ClipboardList, tone: "blue" },
  task_reassigned: { icon: Repeat, tone: "blue" },
  assignment_rejected: { icon: UserX, tone: "amber" },
  work_submitted: { icon: Send, tone: "violet" },
  changes_requested: { icon: RotateCcw, tone: "amber" },
  submission_approved: { icon: CircleCheckBig, tone: "green" },
  blocker_reported: { icon: OctagonAlert, tone: "red" },
  blocker_resolved: { icon: ShieldCheck, tone: "green" },
  blocker_resolver_changed: { icon: ArrowRightLeft, tone: "amber" },
  management_resolution: { icon: TriangleAlert, tone: "red" },
  deadline_due_soon: { icon: CalendarClock, tone: "amber" },
  deadline_overdue: { icon: CalendarX2, tone: "red" },
  project_manager_transferred: { icon: FolderKanban, tone: "green" },
};
const when = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: organizationTimeZone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

async function post(body: object) {
  const response = await fetch("/api/notifications", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 401) {
    window.location.replace("/login");
    return false;
  }
  return response.ok;
}

export function NotificationList({ data }: { data: Inbox }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(body: object) {
    setBusy(true);
    setError("");
    const ok = await post(body).catch(() => false);
    setBusy(false);
    if (!ok) {
      setError("Couldn't update notifications. Try again.");
      return;
    }
    announceNotificationsChanged();
    startTransition(() => router.refresh());
  }
  async function open(item: Item) {
    if (!item.href) return;
    // Opening only records that it was read; the destination re-checks access.
    if (!item.readAt) {
      await post({ action: "read", id: item.id }).catch(() => false);
      announceNotificationsChanged();
    }
    router.push(item.href);
  }
  const disabled = busy || pending;
  const link = (filter: string, page = 1) =>
    `/notifications?${new URLSearchParams({ filter, page: String(page) })}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <nav aria-label="Notification filters" className="-mb-px flex gap-1">
          {[
            ["all", "All", data.filter === "all" ? data.total : null],
            ["unread", "Unread", data.unread],
          ].map(([key, label, count]) => (
            <Link
              key={String(key)}
              href={link(String(key))}
              aria-current={data.filter === key ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
                data.filter === key && "border-primary text-foreground",
              )}
            >
              {label}
              {count !== null && (
                <span className="rounded-full bg-muted px-2 text-xs tabular-nums">
                  {count}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <Button
          variant="outline"
          size="sm"
          className="mb-2"
          disabled={disabled || data.unread === 0}
          onClick={() => change({ action: "read_all" })}
        >
          Mark all as read
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--tone-red-fg)]">
          {error}
        </p>
      )}
      <section
        aria-label="Notifications list"
        className="overflow-hidden rounded-xl border border-border bg-white shadow-[var(--shadow-card)]"
      >
        {data.notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <BellOff
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">
              {data.filter === "unread"
                ? "No unread notifications."
                : "You're all caught up."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {data.notifications.map((n) => {
              const { icon: Icon, tone } = icons[n.type] ?? {
                icon: ClipboardList,
                tone: "gray",
              };
              const unread = !n.readAt;
              return (
                <li
                  key={n.id}
                  aria-label={`${unread ? "Unread: " : ""}${n.title}`}
                  className={cn(
                    "flex gap-3.5 px-4 py-4 sm:px-5",
                    unread && "bg-accent/40",
                  )}
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      background: `var(--tone-${tone}-bg)`,
                      color: `var(--tone-${tone}-fg)`,
                    }}
                  >
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <h2
                        className={cn(
                          "flex items-center gap-2 text-sm",
                          unread ? "font-semibold" : "font-medium",
                        )}
                      >
                        {unread && (
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full bg-primary"
                          />
                        )}
                        {n.title}
                      </h2>
                      <time
                        dateTime={n.createdAt}
                        className="text-xs text-muted-foreground"
                      >
                        {when(n.createdAt)}
                      </time>
                    </div>
                    <p className="mt-1 break-words text-sm text-muted-foreground">
                      {n.message}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {n.href && (
                        <Button
                          size="sm"
                          variant={unread ? "default" : "outline"}
                          onClick={() => open(n)}
                        >
                          {n.href.includes("/tasks/")
                            ? "Open task"
                            : "Open project"}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() =>
                          change({
                            action: unread ? "read" : "unread",
                            id: n.id,
                          })
                        }
                      >
                        {unread ? "Mark as read" : "Mark as unread"}
                      </Button>
                      {n.context && (
                        <span className="text-xs text-muted-foreground">
                          {n.context}
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {data.pages > 1 && (
        <nav
          aria-label="Notifications pagination"
          className="flex items-center justify-between gap-3"
        >
          {data.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link(data.filter, data.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {data.page} of {data.pages}
          </span>
          {data.page < data.pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link(data.filter, data.page + 1)}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}

import Link from "next/link";
import type { myWork } from "@/lib/my-work";
import { taskDisplayStatus, priorityLabels } from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { PendingAssignments } from "./pending-assignments";
import { MyWorkTimer, QuickStartTimer } from "./work-timer";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { blockerTypeLabels } from "@/lib/blocker-rules";
import { ResolveBlocker } from "./task-blockers";
export function MyWorkList({
  data,
}: {
  data: Awaited<ReturnType<typeof myWork>>;
}) {
  const pages = Object.fromEntries(
    data.groups.map((g) => [g.key + "Page", String(g.page)]),
  );
  return (
    <div className="space-y-8">
      <MyWorkTimer key={data.time.serverNow} initial={data.time} />
      <PendingAssignments data={data} />
      {data.blockerGroups.map((group) => (
        <section key={group.key} aria-label={group.title} className="space-y-4">
          <h2 className="text-xl font-semibold">{group.title}</h2>
          {!group.tasks.length && (
            <p className="text-sm text-muted-foreground">
              No blockers in this group.
            </p>
          )}
          {group.tasks.map((t) => (
            <article
              key={t.id}
              className="space-y-3 rounded-xl border border-border bg-white p-5"
            >
              <h3 className="break-words font-semibold">
                <Link
                  className="underline"
                  href={`/projects/${t.projectId}/tasks/${t.id}#blockers`}
                >
                  {t.title}
                </Link>
              </h3>
              <p className="break-words text-sm">
                {t.project.name} · {blockerTypeLabels[t.blocker!.type]}
              </p>
              <p className="break-words text-sm">
                {t.blocker!.reason.slice(0, 240)}
              </p>
              <p className="text-xs text-muted-foreground">
                Reported{" "}
                {new Intl.DateTimeFormat("en-IN", {
                  timeZone: organizationTimeZone,
                  dateStyle: "medium",
                }).format(new Date(t.blocker!.reportedAt))}{" "}
                · Action Required By: {t.actionOwner?.name}
              </p>
              {group.key === "waitingMe" && (
                <ResolveBlocker
                  key={t.project.version}
                  projectId={t.projectId}
                  taskId={t.id}
                  blockerId={t.blocker!.id}
                  version={t.project.version}
                  manager={t.actionOwner?.id === t.project.manager.id}
                />
              )}
            </article>
          ))}
          <nav
            aria-label={`${group.title} pagination`}
            className="flex justify-between gap-3"
          >
            {group.page > 1 ? (
              <Link
                className="underline"
                href={`?${group.key}Page=${group.page - 1}`}
              >
                Previous blockers
              </Link>
            ) : (
              <span />
            )}
            {group.hasNext && (
              <Link
                className="underline"
                href={`?${group.key}Page=${group.page + 1}`}
              >
                Next blockers
              </Link>
            )}
          </nav>
        </section>
      ))}
      {data.groups.map((group) => (
        <section key={group.key} aria-label={group.title} className="space-y-4">
          <h2 className="text-xl font-semibold">{group.title}</h2>
          {!group.tasks.length && (
            <p className="rounded-xl border border-dashed border-border bg-white p-5 text-sm text-muted-foreground">
              No tasks in this group.
            </p>
          )}
          {group.tasks.map((t) => (
            <article
              key={t.id}
              className="space-y-3 rounded-xl border border-border bg-white p-5"
            >
              <h3 className="break-words font-semibold">
                <Link
                  className="underline underline-offset-4"
                  href={`/projects/${t.projectId}/tasks/${t.id}`}
                >
                  {t.title}
                </Link>
              </h3>
              <p className="break-words text-sm text-muted-foreground">
                {t.project.name} · Due {formatCalendarDate(t.dueDate)}
              </p>
              <div className="flex flex-wrap gap-2">
                <Badge>{priorityLabels[t.priority]}</Badge>
                <Badge>{taskDisplayStatus(t)}</Badge>
                {t.blocker && <Badge>Blocked</Badge>}
              </div>
              {group.key === "progress" &&
                !t.blocker &&
                t.reviewerId &&
                t.project.status !== "on_hold" &&
                !data.time.active && (
                  <QuickStartTimer
                    projectId={t.projectId}
                    taskId={t.id}
                    projectVersion={t.project.version}
                  />
                )}
              <p className="break-words text-sm">
                <strong>Action Required By:</strong>{" "}
                {t.actionOwner?.name ?? "Nobody"}
              </p>
              {t.reviewerId === null && (
                <p className="text-sm">
                  Manager action required: select an eligible reviewer.
                </p>
              )}
              <Button asChild variant="outline">
                <Link href={`/projects/${t.projectId}/tasks/${t.id}`}>
                  {group.key === "review"
                    ? "Review submission"
                    : group.key === "ready"
                      ? "Open task to start"
                      : group.key === "changes"
                        ? "View feedback and resume"
                        : t.blocker
                          ? "View blocker"
                          : "Update or submit work"}
                </Link>
              </Button>
            </article>
          ))}
          <nav
            aria-label={`${group.title} pagination`}
            className="flex justify-between gap-3"
          >
            {group.page > 1 ? (
              <Button asChild variant="outline">
                <Link
                  href={`?${new URLSearchParams({ ...pages, page: String(data.page), [group.key + "Page"]: String(group.page - 1) })}`}
                >
                  Previous {group.title.toLowerCase()} tasks
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {group.hasNext && (
              <Button asChild variant="outline">
                <Link
                  href={`?${new URLSearchParams({ ...pages, page: String(data.page), [group.key + "Page"]: String(group.page + 1) })}`}
                >
                  Next {group.title.toLowerCase()} tasks
                </Link>
              </Button>
            )}
          </nav>
        </section>
      ))}
    </div>
  );
}

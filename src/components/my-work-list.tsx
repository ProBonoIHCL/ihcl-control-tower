import Link from "next/link";
import type { myWork } from "@/lib/my-work";
import { taskDisplayStatus, priorityLabels } from "@/lib/task-rules";
import { formatCalendarDate } from "@/lib/project-rules";
import { PendingAssignments } from "./pending-assignments";
import { MyWorkTimer, QuickStartTimer } from "./work-timer";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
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
              </div>
              {group.key === "progress" &&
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

import Link from "next/link";
import type { Workspace } from "@/lib/my-work";
import { taskDisplayStatus, priorityLabels } from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { AssignmentAcknowledgement } from "./task-assignment";
import { MyWorkTimer, QuickStartTimer } from "./work-timer";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { ResolveBlocker } from "./task-blockers";
import { Choice, Field } from "./project-fields";
import { PlanTask, WorkspaceStart } from "./workspace-actions";
type Task = Workspace["sections"]["needs"]["tasks"][number];
const card = "min-w-0 rounded-xl border border-border bg-white p-5 sm:p-6";
const dateTime = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: organizationTimeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
export function MyWorkList({ data }: { data: Workspace }) {
  const { sections: s } = data;
  const pages = {
    actionPage: s.needs.page,
    activePage: s.active.page,
    waitingPage: s.waiting.page,
    duePage: s.deadlines.page,
    planPage: s.today.page,
    upcomingPage: s.upcoming.page,
    timePage: data.time.page,
  };
  function pagination(
    section: Workspace["sections"]["needs"],
    key: string,
    label: string,
  ) {
    const href = (page: number) =>
      `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, String(v)])), q: data.filters.q, status: data.filters.status, [key]: String(page) })}`;
    return (
      section.pages > 1 && (
        <nav
          aria-label={`${label} pagination`}
          className="mt-4 flex flex-wrap items-center justify-between gap-3"
        >
          {section.page > 1 ? (
            <Link className="underline" href={href(section.page - 1)}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {section.page} of {section.pages}
          </span>
          {section.hasNext && (
            <Link className="underline" href={href(section.page + 1)}>
              Next
            </Link>
          )}
        </nav>
      )
    );
  }
  function title(t: Task) {
    return (
      <div className="min-w-0 space-y-2">
        <h3 className="break-words font-semibold">
          <Link
            className="underline underline-offset-4"
            href={`/projects/${t.projectId}/tasks/${t.id}`}
          >
            {t.title}
          </Link>
        </h3>
        <p className="break-words text-sm text-muted-foreground">
          <Link className="underline" href={`/projects/${t.projectId}`}>
            {t.project.name}
          </Link>{" "}
          · Due {formatCalendarDate(t.dueDate)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge>{priorityLabels[t.priority]}</Badge>
          <Badge>
            {t.assignmentStatus === "pending_acceptance"
              ? "Pending Acceptance"
              : taskDisplayStatus(t)}
          </Badge>
          {t.overdue && <Badge tone="alert">Overdue</Badge>}
          {t.blocker && <Badge tone="alert">Blocked</Badge>}
          {t.project.status === "on_hold" && <Badge>Project on hold</Badge>}
        </div>
      </div>
    );
  }
  function plan(t: Task) {
    return t.mine && <PlanTask key={t.id} task={t} today={data.today} />;
  }
  const canExecute = (t: Task) =>
    !t.blocker &&
    !!t.reviewerId &&
    t.project.status !== "on_hold" &&
    !["completed", "cancelled"].includes(t.milestone?.status ?? "");
  return (
    <div className="space-y-7">
      <section aria-label="Personal overview" className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ["Needs my action", data.counts.needs, "#needs-action"],
            ["Due soon", data.counts.dueSoon, "#deadlines"],
            ["Waiting on others", data.counts.waiting, "#waiting"],
          ].map(([label, value, href]) => (
            <a
              key={label}
              href={String(href)}
              className={`${card} block hover:border-primary`}
            >
              <p className="text-xs font-medium text-muted-foreground">
                {label}
              </p>
              <p className="mt-3 font-mono text-2xl font-semibold">{value}</p>
            </a>
          ))}
        </div>
      </section>
      <section
        id="needs-action"
        aria-label="Needs my action"
        className="space-y-4"
      >
        <h2 className="text-xl font-semibold">
          Needs my action{" "}
          <span className="text-muted-foreground">({s.needs.total})</span>
        </h2>
        {!s.needs.tasks.length && (
          <p className={card}>Nothing needs your action right now.</p>
        )}
        {s.needs.tasks.map((t) => (
          <article key={t.id} className={`${card} space-y-4`}>
            {title(t)}
            <p className="text-sm font-medium">
              {t.reason} · Next action: {t.actionOwner?.name ?? "None"}
            </p>
            {t.assignmentStatus === "pending_acceptance" &&
              t.assigneeId === data.userId && (
                <>
                  <p className="text-xs text-muted-foreground">
                    Assigned by {t.assignedBy?.name}
                    {t.assignedAt ? ` · ${dateTime(t.assignedAt)}` : ""}
                  </p>
                  <AssignmentAcknowledgement
                    projectId={t.projectId}
                    taskId={t.id}
                    version={t.project.version}
                    title={t.title}
                  />
                </>
              )}
            {t.assigneeId === data.userId &&
              t.assignmentStatus === "accepted" &&
              canExecute(t) &&
              ["open", "changes_requested"].includes(t.status) && (
                <WorkspaceStart task={t} />
              )}{" "}
            {t.assigneeId === data.userId &&
              t.status === "in_progress" &&
              canExecute(t) &&
              !data.time.active && (
                <QuickStartTimer
                  projectId={t.projectId}
                  taskId={t.id}
                  projectVersion={t.project.version}
                />
              )}{" "}
            {t.blocker && (
              <>
                <p className="break-words text-sm">
                  {t.blocker.reason.slice(0, 240)}
                </p>
                {t.reason === "Blocker to resolve" && (
                  <details>
                    <summary className="cursor-pointer py-2 text-sm font-medium">
                      Resolve blocker
                    </summary>
                    <ResolveBlocker
                      key={t.blocker.id}
                      projectId={t.projectId}
                      taskId={t.id}
                      blockerId={t.blocker.id}
                      version={t.project.version}
                      manager={t.project.managerId === data.userId}
                    />
                  </details>
                )}
              </>
            )}
            <Button asChild variant="outline">
              <Link
                href={`/projects/${t.projectId}/tasks/${t.id}${t.blocker ? "#blockers" : ""}`}
              >
                {t.reason === "Review decision required"
                  ? "Review submission"
                  : t.reason === "Manager resolution required"
                    ? "Fix assignment"
                    : "Open task"}
              </Link>
            </Button>
            {plan(t)}
          </article>
        ))}
        {pagination(s.needs, "actionPage", "Needs my action")}
      </section>
      <MyWorkTimer key={data.time.serverNow} initial={data.time} />
      <section aria-label="My active tasks" className={card}>
        <h2 className="text-xl font-semibold">My active tasks</h2>
        <details
          className="mt-4"
          open={Boolean(
            data.filters.q || data.filters.status || s.active.page > 1,
          )}
        >
          <summary className="cursor-pointer py-2 text-sm font-medium">
            Show all ({s.active.total})
          </summary>
          <form
            className="my-5 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
            action="/my-work"
          >
            <Field
              label="Search"
              name="q"
              value={data.filters.q}
              maxLength={160}
            />
            <Choice
              label="Status"
              name="status"
              value={data.filters.status}
              required={false}
            >
              <option value="">All statuses</option>
              <option value="open">Ready to Start</option>
              <option value="in_progress">In Progress</option>
              <option value="changes_requested">Changes Requested</option>
              <option value="in_review">In Review</option>
            </Choice>
            <Button type="submit" variant="outline">
              Filter
            </Button>
          </form>
          <div className="divide-y divide-border">
            {s.active.tasks.map((t) => (
              <article key={t.id} className="space-y-3 py-4">
                {title(t)}
                <p className="text-sm">
                  Next action: {t.actionOwner?.name ?? "None"}
                </p>
                {plan(t)}
              </article>
            ))}
          </div>
          {!s.active.tasks.length && (
            <p className="text-sm text-muted-foreground">No matching tasks.</p>
          )}
          {pagination(s.active, "activePage", "My active tasks")}
        </details>
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section id="waiting" aria-label="Waiting on others" className={card}>
          <h2 className="text-xl font-semibold">Waiting on others</h2>
          <div className="divide-y divide-border">
            {s.waiting.tasks.map((t) => (
              <article key={t.id} className="space-y-3 py-4">
                {title(t)}
                <p className="text-sm">
                  {t.blocker
                    ? "Waiting on blocker"
                    : t.status === "in_review"
                      ? "Waiting on review"
                      : "Waiting on Manager"}{" "}
                  · Next action: {t.actionOwner?.name ?? "None"}
                </p>
                {t.waitingSince && (
                  <p className="text-xs text-muted-foreground">
                    Waiting since {dateTime(t.waitingSince)}
                  </p>
                )}
              </article>
            ))}
          </div>
          {!s.waiting.tasks.length && (
            <p className="mt-4 text-sm text-muted-foreground">
              Nothing is waiting on others.
            </p>
          )}
          {pagination(s.waiting, "waitingPage", "Waiting on others")}
        </section>
        <section id="deadlines" aria-label="Due soon" className={card}>
          <h2 className="text-xl font-semibold">Due soon</h2>
          <div className="divide-y divide-border">
            {s.deadlines.tasks.map((t) => (
              <article key={t.id} className="space-y-3 py-4">
                {title(t)}
                <p className="text-sm font-medium">
                  {t.deadlineLabel === "overdue"
                    ? "Overdue"
                    : t.deadlineLabel === "today"
                      ? "Due today"
                      : "Due this week"}
                </p>
              </article>
            ))}
          </div>
          {!s.deadlines.tasks.length && (
            <p className="mt-4 text-sm text-muted-foreground">
              Nothing due in the next seven days.
            </p>
          )}
          {pagination(s.deadlines, "duePage", "Due soon")}
        </section>
      </div>
      <section aria-label="Today's plan" className={card}>
        <h2 className="text-xl font-semibold">Today&apos;s plan</h2>
        {!s.today.tasks.length && (
          <p className="mt-4 text-sm text-muted-foreground">
            Nothing planned for today.
          </p>
        )}
        <div className="divide-y divide-border">
          {s.today.tasks.map((t) => (
            <article key={t.id} className="space-y-3 py-4">
              {title(t)}
              {plan(t)}
            </article>
          ))}
        </div>
        {pagination(s.today, "planPage", "Today's plan")}
        <details className="mt-5">
          <summary className="cursor-pointer py-2 font-medium">
            Other planned work ({s.upcoming.total})
          </summary>
          {s.upcoming.tasks.map((t) => (
            <article
              key={t.id}
              className="space-y-3 border-t border-border py-4"
            >
              {title(t)}
              <p className="text-sm">
                Planned for {formatCalendarDate(t.plan!.plannedDate)}
              </p>
              {plan(t)}
            </article>
          ))}
          {pagination(s.upcoming, "upcomingPage", "Other planned work")}
        </details>
      </section>
    </div>
  );
}

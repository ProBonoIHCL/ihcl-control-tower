import Link from "next/link";
import type { Workspace } from "@/lib/my-work";
import { taskDisplayStatus, priorityLabels } from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { formatWorkTime } from "@/lib/work-time-rules";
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
          <Badge>{taskDisplayStatus(t)}</Badge>
          {t.assignmentStatus === "pending_acceptance" && (
            <Badge>Pending Acceptance</Badge>
          )}
          {t.overdue && <Badge>Overdue</Badge>}
          {t.blocker && <Badge>Blocked</Badge>}
          {t.project.status === "on_hold" && <Badge>Project On Hold</Badge>}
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
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            ["Needs My Action", data.counts.needs, "#needs-action"],
            ["Due Soon", data.counts.dueSoon, "#deadlines"],
            ["Waiting on Others", data.counts.waiting, "#waiting"],
            [
              "Today's Recorded Work Time",
              formatWorkTime(data.time.todayMilliseconds),
              "#work-timer",
            ],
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
        <p className="text-xs leading-5 text-muted-foreground">
          {data.today} · Asia/Kolkata · Due Soon includes today through seven
          calendar days ahead. Categories overlap; do not add their counts. Time
          is a server snapshot; the timer below refreshes its own total.
        </p>
      </section>
      <section
        id="needs-action"
        aria-label="Needs My Action"
        className="space-y-4"
      >
        <div>
          <h2 className="text-xl font-semibold">
            Needs My Action{" "}
            <span className="text-muted-foreground">({s.needs.total})</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your next actions, ordered by overdue commitments, blockers,
            reviews, acknowledgement and returned work.
          </p>
        </div>
        {!s.needs.tasks.length && (
          <p className={card}>Nothing needs your action right now.</p>
        )}
        {s.needs.tasks.map((t) => (
          <article key={t.id} className={`${card} space-y-4`}>
            {title(t)}
            <p className="text-sm font-medium">
              {t.reason} · Action Required By: {t.actionOwner?.name ?? "Nobody"}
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
                      Resolve Blocker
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
                    ? "Resolve task responsibility"
                    : "Open Task"}
              </Link>
            </Button>
            {plan(t)}
          </article>
        ))}
        {pagination(s.needs, "actionPage", "Needs My Action")}
      </section>
      <MyWorkTimer key={data.time.serverNow} initial={data.time} />
      <section aria-label="My Active Tasks" className={card}>
        <h2 className="text-xl font-semibold">My Active Tasks</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Your accepted assignments, including work awaiting review. Use the
          action queue above for quick actions.
        </p>
        <details
          className="mt-4"
          open={Boolean(
            data.filters.q || data.filters.status || s.active.page > 1,
          )}
        >
          <summary className="cursor-pointer py-2 text-sm font-medium">
            Browse and filter active assignments ({s.active.total})
          </summary>
          <form
            className="my-5 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
            action="/my-work"
          >
            <Field
              label="Search my active tasks"
              name="q"
              value={data.filters.q}
              maxLength={160}
            />
            <Choice
              label="Task status"
              name="status"
              value={data.filters.status}
              required={false}
            >
              <option value="">All active states</option>
              <option value="open">Ready to Start</option>
              <option value="in_progress">In Progress</option>
              <option value="changes_requested">Changes Requested</option>
              <option value="in_review">In Review</option>
            </Choice>
            <Button type="submit" variant="outline">
              Filter tasks
            </Button>
          </form>
          <div className="divide-y divide-border">
            {s.active.tasks.map((t) => (
              <article key={t.id} className="space-y-3 py-4">
                {title(t)}
                <p className="text-sm">
                  Action Required By: {t.actionOwner?.name ?? "Nobody"}
                </p>
                {plan(t)}
              </article>
            ))}
          </div>
          {!s.active.tasks.length && (
            <p className="text-sm text-muted-foreground">
              No active tasks match these filters.
            </p>
          )}
          {pagination(s.active, "activePage", "My Active Tasks")}
        </details>
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section id="waiting" aria-label="Waiting on Others" className={card}>
          <h2 className="text-xl font-semibold">Waiting on Others</h2>
          <div className="divide-y divide-border">
            {s.waiting.tasks.map((t) => (
              <article key={t.id} className="space-y-3 py-4">
                {title(t)}
                <p className="text-sm">
                  {t.blocker
                    ? "Waiting for blocker resolution"
                    : t.status === "in_review"
                      ? "Waiting for review decision"
                      : "Waiting for Manager resolution"}{" "}
                  · Action Required By: {t.actionOwner?.name}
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
              None of your work is waiting on others.
            </p>
          )}
          {pagination(s.waiting, "waitingPage", "Waiting on Others")}
        </section>
        <section
          id="deadlines"
          aria-label="Upcoming Deadlines"
          className={card}
        >
          <h2 className="text-xl font-semibold">Upcoming Deadlines</h2>
          <div className="divide-y divide-border">
            {s.deadlines.tasks.map((t) => (
              <article key={t.id} className="space-y-3 py-4">
                {title(t)}
                <p className="text-sm font-medium">
                  {t.deadlineLabel === "overdue"
                    ? "Overdue"
                    : t.deadlineLabel === "today"
                      ? "Due today"
                      : "Due in the next seven days"}
                </p>
              </article>
            ))}
          </div>
          {!s.deadlines.tasks.length && (
            <p className="mt-4 text-sm text-muted-foreground">
              No overdue or upcoming deadlines.
            </p>
          )}
          {pagination(s.deadlines, "duePage", "Upcoming Deadlines")}
        </section>
      </div>
      <section aria-label="Today's Plan" className={card}>
        <h2 className="text-xl font-semibold">Today&apos;s Plan</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Personal intentions only. Planning never changes deadlines, priority,
          workflow, responsibility or recorded time.
        </p>
        {!s.today.tasks.length && (
          <p className="mt-4 text-sm text-muted-foreground">
            No tasks planned for today. Expand Plan this task on an assignment
            to add one.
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
        {pagination(s.today, "planPage", "Today's Plan")}
        <details className="mt-5">
          <summary className="cursor-pointer py-2 font-medium">
            Other planned work ({s.upcoming.total})
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Upcoming dates and unfinished earlier plans; earlier plans are not
            moved automatically.
          </p>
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

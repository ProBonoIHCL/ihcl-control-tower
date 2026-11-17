import Link from "next/link";
import {
  CalendarDays,
  CalendarCheck,
  ClipboardList,
  Clock3,
  Layers,
  TriangleAlert,
} from "lucide-react";
import type { Workspace } from "@/lib/my-work";
import { taskDisplayStatus, priorityLabels } from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { cn } from "@/lib/utils";
import { AcceptAssignmentButton, RejectAssignment } from "./task-assignment";
import { MyWorkTimer, QuickStartTimer } from "./work-timer";
import { Badge, StatusBadge } from "./ui/badge";
import { Button } from "./ui/button";
import { Person } from "./ui/avatar";
import { Panel, StatCard } from "./ui/panel";
import { ResolveBlocker } from "./task-blockers";
import { Choice, Field } from "./project-fields";
import { PlanTask, WorkspaceStart } from "./workspace-actions";
import { priorityMarker } from "./work-ui";

type Task = Workspace["sections"]["needs"]["tasks"][number];
type Section = Workspace["sections"]["needs"];

const dateTime = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: organizationTimeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));

/** Desktop table columns; rows stack on narrow screens. */
const columns =
  "@3xl:grid @3xl:grid-cols-[minmax(0,2.2fr)_minmax(6.5rem,0.9fr)_minmax(9rem,1fr)_minmax(8rem,1fr)_auto] @3xl:items-center @3xl:gap-4";

function TableHead({ labels }: { labels: string[] }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "hidden border-b border-border pb-2.5 text-xs font-medium text-muted-foreground",
        columns,
      )}
    >
      {labels.map((label, i) => (
        <span
          key={label}
          className={i === labels.length - 1 ? "text-right" : ""}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

function statusLabel(t: Task) {
  return t.assignmentStatus === "pending_acceptance"
    ? "Pending Acceptance"
    : taskDisplayStatus(t);
}

function DueCell({ t }: { t: Task }) {
  return (
    <div className="text-sm">
      <span className="@3xl:hidden text-muted-foreground">Due </span>
      {formatCalendarDate(t.dueDate)}
      {t.deadlineLabel && (
        <span
          className={cn(
            "block text-xs font-semibold",
            t.deadlineLabel === "overdue"
              ? "text-[var(--tone-red-fg)]"
              : t.deadlineLabel === "today"
                ? "text-primary"
                : "text-[var(--tone-amber-fg)]",
          )}
        >
          {t.deadlineLabel === "overdue"
            ? "Overdue"
            : t.deadlineLabel === "today"
              ? "Today"
              : "Due soon"}
        </span>
      )}
    </div>
  );
}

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
  function pagination(section: Section, key: string, label: string) {
    const href = (page: number) =>
      `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, String(v)])), q: data.filters.q, status: data.filters.status, [key]: String(page) })}`;
    return (
      section.pages > 1 && (
        <nav
          aria-label={`${label} pagination`}
          className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          {section.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={href(section.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {section.page} of {section.pages}
          </span>
          {section.hasNext ? (
            <Button asChild variant="outline" size="sm">
              <Link href={href(section.page + 1)}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )
    );
  }
  const taskLink = (t: Task) => `/projects/${t.projectId}/tasks/${t.id}`;
  function taskCell(t: Task) {
    return (
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            "mt-1.5 size-2.5 shrink-0 rounded-sm",
            priorityMarker(t.priority),
          )}
          title={`${priorityLabels[t.priority]} priority`}
        />
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold">
            <Link className="hover:underline" href={taskLink(t)}>
              {t.title}
            </Link>
          </h3>
          <p className="mt-0.5 break-words text-xs text-muted-foreground">
            <Link className="hover:underline" href={`/projects/${t.projectId}`}>
              {t.project.name}
            </Link>
            {" · "}
            {priorityLabels[t.priority]} priority
            {t.project.status === "on_hold" && " · Project on hold"}
          </p>
        </div>
      </div>
    );
  }
  function statusCell(t: Task) {
    return (
      <div className="flex flex-wrap gap-1.5">
        <StatusBadge label={statusLabel(t)} />
        {t.blocker && <Badge tone="red">Blocked</Badge>}
      </div>
    );
  }
  function court(t: Task) {
    return (
      <div className="text-sm">
        {t.actionOwner ? (
          <Person
            name={t.actionOwner.name}
            you={t.actionOwner.id === data.userId}
          />
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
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

  function primaryAction(t: Task) {
    const mineAccepted =
      t.assigneeId === data.userId && t.assignmentStatus === "accepted";
    const ack = {
      projectId: t.projectId,
      taskId: t.id,
      version: t.project.version,
      title: t.title,
    };
    if (
      t.assignmentStatus === "pending_acceptance" &&
      t.assigneeId === data.userId
    )
      return <AcceptAssignmentButton {...ack} size="sm" />;
    if (
      mineAccepted &&
      canExecute(t) &&
      ["open", "changes_requested"].includes(t.status)
    )
      return <WorkspaceStart task={t} size="sm" />;
    if (
      t.assigneeId === data.userId &&
      t.status === "in_progress" &&
      canExecute(t) &&
      !data.time.active
    )
      return (
        <QuickStartTimer
          projectId={t.projectId}
          taskId={t.id}
          projectVersion={t.project.version}
          size="sm"
        />
      );
    return null;
  }

  const needsTotal = s.needs.total;
  return (
    <div className="space-y-6">
      <section
        aria-label="Personal overview"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          label="Needs my action"
          value={data.counts.needs}
          icon={ClipboardList}
          tone="red"
          href="#needs-action"
          highlight
        />
        <StatCard
          label="Due soon"
          value={data.counts.dueSoon}
          icon={CalendarDays}
          tone="amber"
          href="#deadlines"
        />
        <StatCard
          label="Waiting on others"
          value={data.counts.waiting}
          icon={Clock3}
          tone="neutral"
          href="#waiting"
        />
        <StatCard
          label="My active tasks"
          value={s.active.total}
          icon={Layers}
          tone="green"
          href="#active"
        />
      </section>

      <nav
        aria-label="My Work sections"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-border"
      >
        {[
          ["#needs-action", "Needs my action", needsTotal],
          ["#active", "Active", s.active.total],
          ["#waiting", "Waiting", s.waiting.total],
          ["#deadlines", "Due soon", s.deadlines.total],
          ["#plan", "Plan", s.today.total + s.upcoming.total],
        ].map(([href, label, total]) => (
          <a
            key={href}
            href={String(href)}
            className="-mb-px flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {label}
            <span className="rounded-full bg-muted px-2 text-xs tabular-nums">
              {total}
            </span>
          </a>
        ))}
      </nav>

      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Panel
            id="needs-action"
            aria-label="Needs my action"
            className="scroll-mt-24"
            title={
              <>
                Needs my action{" "}
                <span className="font-normal text-muted-foreground">
                  ({needsTotal})
                </span>
              </>
            }
            icon={TriangleAlert}
          >
            {!s.needs.tasks.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nothing needs your action right now.
              </p>
            ) : (
              <>
                <TableHead
                  labels={[
                    "Task",
                    "Due date",
                    "Status",
                    "Whose court?",
                    "Next action",
                  ]}
                />
                <div className="divide-y divide-border">
                  {s.needs.tasks.map((t) => {
                    const action = primaryAction(t);
                    const reviewing = t.reason === "Review decision required";
                    const fixing = t.reason === "Manager resolution required";
                    const pendingMine =
                      t.assignmentStatus === "pending_acceptance" &&
                      t.assigneeId === data.userId;
                    const resolving =
                      t.blocker && t.reason === "Blocker to resolve";
                    return (
                      <article key={t.id} className="space-y-3 py-4">
                        <div
                          className={cn("space-y-3 @3xl:space-y-0", columns)}
                        >
                          {taskCell(t)}
                          <DueCell t={t} />
                          {statusCell(t)}
                          {court(t)}
                          <div className="flex flex-wrap items-center gap-2 @3xl:justify-end">
                            {action}
                            <Button
                              asChild
                              size="sm"
                              variant={
                                action && !reviewing && !fixing
                                  ? "outline"
                                  : "default"
                              }
                            >
                              <Link
                                href={`${taskLink(t)}${t.blocker ? "#blockers" : ""}`}
                              >
                                {reviewing
                                  ? "Review submission"
                                  : fixing
                                    ? "Fix assignment"
                                    : "Open task"}
                              </Link>
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-1.5 text-sm @3xl:pl-[1.375rem]">
                          <p>
                            <span className="font-medium">{t.reason}</span>
                            {pendingMine && t.assignedBy && (
                              <span className="text-muted-foreground">
                                {" · "}Assigned by {t.assignedBy.name}
                                {t.assignedAt
                                  ? `, ${dateTime(t.assignedAt)}`
                                  : ""}
                              </span>
                            )}
                          </p>
                          {t.blocker && (
                            <p className="break-words text-muted-foreground">
                              {t.blocker.reason.slice(0, 240)}
                            </p>
                          )}
                          {(pendingMine || resolving || t.mine) && (
                            <div className="flex flex-wrap gap-x-6 gap-y-1">
                              {pendingMine && (
                                <RejectAssignment
                                  projectId={t.projectId}
                                  taskId={t.id}
                                  version={t.project.version}
                                  title={t.title}
                                  className="w-full sm:w-auto"
                                />
                              )}
                              {resolving && (
                                <details className="w-full">
                                  <summary className="cursor-pointer py-1 font-medium">
                                    Resolve blocker
                                  </summary>
                                  <ResolveBlocker
                                    key={t.blocker!.id}
                                    projectId={t.projectId}
                                    taskId={t.id}
                                    blockerId={t.blocker!.id}
                                    version={t.project.version}
                                    manager={
                                      t.project.managerId === data.userId
                                    }
                                  />
                                </details>
                              )}
                              {plan(t)}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
            {pagination(s.needs, "actionPage", "Needs my action")}
          </Panel>

          <Panel
            id="active"
            aria-label="My active tasks"
            className="scroll-mt-24"
            title="My active tasks"
            icon={Layers}
          >
            <form
              className="mb-4 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
              action="/my-work#active"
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
            {s.active.tasks.length > 0 && (
              <TableHead
                labels={["Task", "Due date", "Status", "Whose court?", ""]}
              />
            )}
            <div className="divide-y divide-border">
              {s.active.tasks.map((t) => (
                <article key={t.id} className="space-y-2 py-4">
                  <div className={cn("space-y-3 @3xl:space-y-0", columns)}>
                    {taskCell(t)}
                    <DueCell t={t} />
                    {statusCell(t)}
                    {court(t)}
                    <div className="@3xl:text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={taskLink(t)}>Open task</Link>
                      </Button>
                    </div>
                  </div>
                  {t.mine && (
                    <div className="@3xl:pl-[1.375rem]">{plan(t)}</div>
                  )}
                </article>
              ))}
            </div>
            {!s.active.tasks.length && (
              <p className="py-4 text-sm text-muted-foreground">
                No matching tasks.
              </p>
            )}
            {pagination(s.active, "activePage", "My active tasks")}
          </Panel>

          <div className="grid items-start gap-6 2xl:grid-cols-2">
            <Panel
              id="waiting"
              aria-label="Waiting on others"
              className="scroll-mt-24"
              title="Waiting on others"
              icon={Clock3}
            >
              <div className="divide-y divide-border">
                {s.waiting.tasks.map((t) => (
                  <article key={t.id} className="space-y-2 py-3.5">
                    {taskCell(t)}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-[1.375rem] text-sm">
                      <span className="text-muted-foreground">
                        {t.blocker
                          ? "Waiting on blocker"
                          : t.status === "in_review"
                            ? "Waiting on review"
                            : "Waiting on Manager"}{" "}
                        · Next action:
                      </span>
                      {court(t)}
                    </div>
                    {t.waitingSince && (
                      <p className="pl-[1.375rem] text-xs text-muted-foreground">
                        Waiting since {dateTime(t.waitingSince)}
                      </p>
                    )}
                  </article>
                ))}
              </div>
              {!s.waiting.tasks.length && (
                <p className="text-sm text-muted-foreground">
                  Nothing is waiting on others.
                </p>
              )}
              {pagination(s.waiting, "waitingPage", "Waiting on others")}
            </Panel>
            <Panel
              id="deadlines"
              aria-label="Due soon"
              className="scroll-mt-24"
              title="Due soon"
              icon={CalendarDays}
            >
              <div className="divide-y divide-border">
                {s.deadlines.tasks.map((t) => (
                  <article
                    key={t.id}
                    className="flex items-start justify-between gap-3 py-3.5"
                  >
                    {taskCell(t)}
                    <p className="shrink-0 text-right text-sm font-medium">
                      {t.deadlineLabel === "overdue" ? (
                        <Badge tone="red">Overdue</Badge>
                      ) : t.deadlineLabel === "today" ? (
                        <Badge tone="amber">Due today</Badge>
                      ) : (
                        <Badge>Due this week</Badge>
                      )}
                      <span className="mt-1 block text-xs font-normal text-muted-foreground">
                        {formatCalendarDate(t.dueDate)}
                      </span>
                    </p>
                  </article>
                ))}
              </div>
              {!s.deadlines.tasks.length && (
                <p className="text-sm text-muted-foreground">
                  Nothing due in the next seven days.
                </p>
              )}
              {pagination(s.deadlines, "duePage", "Due soon")}
            </Panel>
          </div>

          <Panel
            id="plan"
            aria-label="Today's plan"
            className="scroll-mt-24"
            title="Today's plan"
            icon={CalendarCheck}
          >
            {!s.today.tasks.length && (
              <p className="text-sm text-muted-foreground">
                Nothing planned for today.
              </p>
            )}
            <div className="divide-y divide-border">
              {s.today.tasks.map((t) => (
                <article key={t.id} className="space-y-2 py-3.5">
                  {taskCell(t)}
                  <div className="pl-[1.375rem]">{plan(t)}</div>
                </article>
              ))}
            </div>
            {pagination(s.today, "planPage", "Today's plan")}
            <details className="mt-4 border-t border-border pt-3">
              <summary className="cursor-pointer py-2 text-sm font-medium">
                Other planned work ({s.upcoming.total})
              </summary>
              {s.upcoming.tasks.map((t) => (
                <article
                  key={t.id}
                  className="space-y-2 border-t border-border py-3.5"
                >
                  {taskCell(t)}
                  <p className="pl-[1.375rem] text-sm text-muted-foreground">
                    Planned for {formatCalendarDate(t.plan!.plannedDate)}
                  </p>
                  <div className="pl-[1.375rem]">{plan(t)}</div>
                </article>
              ))}
              {pagination(s.upcoming, "upcomingPage", "Other planned work")}
            </details>
          </Panel>
        </div>
        <div className="min-w-0">
          <MyWorkTimer key={data.time.serverNow} initial={data.time} />
        </div>
      </div>
    </div>
  );
}

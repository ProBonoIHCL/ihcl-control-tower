import Link from "next/link";
import type { ReportData } from "@/lib/reports";
import {
  formatCalendarDate,
  statusLabels,
  organizationTimeZone,
} from "@/lib/project-rules";
import { priorityLabels, taskDisplayStatus } from "@/lib/task-rules";
import { formatWorkTime } from "@/lib/work-time-rules";
import { Field, Choice } from "./project-fields";
import { ReportRefresh } from "./report-refresh";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
const card =
  "min-w-0 rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)] sm:p-6";
const cell = "px-3 py-4 text-left align-top text-sm";
const filterNames: Record<string, string> = {
  open: "Open Tasks",
  completed: "Completed Tasks",
  overdue: "Overdue Tasks",
  reviews: "Pending Reviews",
  blockers: "Open Blockers",
  management: "Assignment Issues",
  manager_action: "Waiting on Manager",
  assigned: "Open Assigned Tasks",
  assigned_overdue: "Overdue Assigned Tasks",
  in_progress: "In Progress Tasks",
  all: "All Tasks",
};
type ReportTask = ReportData["tasks"]["rows"][number];
export function ManagementReports({ data: d }: { data: ReportData }) {
  const head = d.role === "department_head";
  const base: Record<string, string> = {
    q: d.filters.q,
    status: d.filters.status,
    managerId: d.filters.managerId,
    overdue: d.filters.overdue ? "yes" : "",
    blocked: d.filters.blocked ? "yes" : "",
    target: d.filters.target,
    projectId: d.filters.projectId,
    view: d.view,
    taskFilter: d.taskFilter,
    employeeId: d.employeeId,
  };
  const href = (change: Record<string, string> = {}) =>
    `/reports?${new URLSearchParams(Object.fromEntries(Object.entries({ ...base, ...change }).filter(([, value]) => value !== "")))}`;
  const taskLink = (filter: string, extra: Record<string, string> = {}) =>
    href({ view: "tasks", taskFilter: filter, employeeId: "", ...extra });
  function pagination(
    p: { page: number; pages: number; total: number },
    key: string,
    label: string,
  ) {
    return (
      p.pages > 1 && (
        <nav
          aria-label={`${label} pagination`}
          className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          {p.page > 1 ? (
            <Link
              className="underline"
              href={href({ [key]: String(p.page - 1) })}
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span>
            Page {p.page} of {p.pages} · {p.total} records
          </span>
          {p.page < p.pages && (
            <Link
              className="underline"
              href={href({ [key]: String(p.page + 1) })}
            >
              Next
            </Link>
          )}
        </nav>
      )
    );
  }
  function taskRows(rows: ReportTask[]) {
    return (
      <div className="divide-y divide-border">
        {rows.map((t) => (
          <article key={t.id} className="space-y-3 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h3 className="min-w-0 break-words font-semibold">
                <Link
                  className="underline underline-offset-4"
                  href={`/projects/${t.projectId}/tasks/${t.id}${t.blocked ? "#blockers" : ""}`}
                >
                  {t.title}
                </Link>
              </h3>
              <div className="flex flex-wrap gap-2">
                <Badge>{priorityLabels[t.priority]}</Badge>
                <Badge>{taskDisplayStatus(t)}</Badge>
                {t.overdue && <Badge tone="alert">Overdue</Badge>}
                {t.blocked && <Badge tone="alert">Blocked</Badge>}
              </div>
            </div>
            <p className="break-words text-sm text-muted-foreground">
              <Link className="underline" href={`/projects/${t.projectId}`}>
                {t.projectName}
              </Link>{" "}
              · Due {formatCalendarDate(t.dueDate)}
            </p>
            <p className="break-words text-sm">
              {t.reason} · <strong>Next action:</strong>{" "}
              {t.actionOwner?.name ?? "None"}
            </p>
            <p className="text-xs text-muted-foreground">
              Assignee: {t.assignee?.name ?? "Unassigned"}
              {t.reviewer ? ` · Reviewer: ${t.reviewer.name}` : ""}
            </p>
            <Link
              className="inline-block py-2 text-sm text-primary underline"
              href={`/projects/${t.projectId}/tasks/${t.id}${t.blocked ? "#blockers" : ""}`}
            >
              {t.pendingReview
                ? head || t.actionOwner?.id !== d.userId
                  ? "Open review"
                  : "Review submission"
                : t.blocked
                  ? "Open blocker"
                  : "Open task"}
            </Link>
          </article>
        ))}
      </div>
    );
  }
  const metrics = [
    {
      label: head ? "Total Projects" : "Managed Projects",
      value: d.totals.projects,
      href: href({ view: "projects", employeeId: "" }),
    },
    {
      label: "Active Projects",
      value: d.totals.active,
      href: href({ view: "projects", status: "active", employeeId: "" }),
    },
    { label: "Open Tasks", value: d.totals.open, href: taskLink("open") },
    head
      ? {
          label: "Completed Tasks",
          value: d.totals.completed,
          href: taskLink("completed"),
        }
      : {
          label: "Pending Reviews",
          value: d.totals.reviews,
          href: taskLink("reviews"),
        },
    {
      label: "Overdue Tasks",
      value: d.totals.overdue,
      href: taskLink("overdue"),
    },
    {
      label: "Open Blockers",
      value: d.totals.blockers,
      href: taskLink("blockers"),
    },
  ];
  const stats = d.projects;
  const workload = (
    <section id="workload" aria-label="Employee workload" className={card}>
      <h2 className="text-xl font-semibold">Employee workload</h2>
      <p className="my-3 text-sm text-muted-foreground">
        Time recorded this week: {formatCalendarDate(d.week.startDate)}–
        {formatCalendarDate(d.week.endDate)}
      </p>
      <div
        className="overflow-x-auto rounded-lg border border-border"
        role="region"
        aria-label="Workload table"
        tabIndex={0}
      >
        <table className="w-full min-w-[800px] border-collapse">
          <caption className="sr-only">
            Employee assignments and time recorded this week
          </caption>
          <thead className="bg-muted">
            <tr>
              {[
                "Employee",
                "Open tasks",
                "Overdue",
                "In Progress",
                "Estimated hours",
                "This week",
              ].map((x) => (
                <th key={x} scope="col" className={cell}>
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {d.workload.rows.map((p) => (
              <tr key={p.id}>
                <th scope="row" className={`${cell} font-medium`}>
                  <span className="block">{p.name}</span>
                  {!p.currentMember && (
                    <span className="text-xs font-normal text-muted-foreground">
                      Former member
                    </span>
                  )}
                </th>
                <td className={cell}>
                  <Link
                    className="underline"
                    href={taskLink("assigned", { employeeId: p.id })}
                  >
                    {p.open}
                  </Link>
                </td>
                <td className={cell}>
                  <Link
                    className="underline"
                    href={taskLink("assigned_overdue", { employeeId: p.id })}
                  >
                    {p.overdue}
                  </Link>
                </td>
                <td className={cell}>
                  <Link
                    className="underline"
                    href={taskLink("in_progress", { employeeId: p.id })}
                  >
                    {p.inProgress}
                  </Link>
                </td>
                <td className={cell}>{p.estimatedHours.toFixed(2)}</td>
                <td className={`${cell} font-mono`}>
                  {formatWorkTime(p.recordedMilliseconds)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!d.workload.rows.length && (
        <p className="mt-4 text-sm text-muted-foreground">
          No members or recorded time.
        </p>
      )}
      {pagination(d.workload, "workloadPage", "Employee workload")}
    </section>
  );
  return (
    <div className="space-y-6">
      <section
        aria-label="Report overview"
        className="grid grid-cols-2 gap-3 xl:grid-cols-3"
      >
        {metrics.map((m) => {
          const contents = (
            <>
              <p className="text-xs font-medium text-muted-foreground">
                {m.label}
              </p>
              <p className="mt-3 font-mono text-3xl font-semibold">{m.value}</p>
            </>
          );
          return m.value > 0 ? (
            <Link
              key={m.label}
              href={m.href}
              className={`${card} hover:border-primary`}
            >
              {contents}
            </Link>
          ) : (
            <div key={m.label} className={card}>
              {contents}
            </div>
          );
        })}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-5 text-muted-foreground">
          As of{" "}
          {new Intl.DateTimeFormat("en-IN", {
            timeZone: organizationTimeZone,
            dateStyle: "medium",
            timeStyle: "medium",
          }).format(new Date(d.serverNow))}{" "}
          IST
        </p>
        <ReportRefresh />
      </div>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer py-2">How these are counted</summary>
        <p className="mt-2 leading-6">
          Open tasks exclude completed and cancelled tasks. Overdue tasks are
          open tasks past their due date. A task can appear in more than one
          count. Task completion counts only tasks without subtasks.
        </p>
      </details>
      <section aria-label="Report filters" className={card}>
        <h2 className="text-lg font-semibold">Project scope</h2>
        <form
          action="/reports"
          className="mt-4 grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <input type="hidden" name="view" value={d.view} />
          {d.filters.projectId && (
            <input type="hidden" name="projectId" value={d.filters.projectId} />
          )}
          <Field
            label="Search projects"
            name="q"
            value={d.filters.q}
            maxLength={160}
          />
          <Choice
            label="Project status"
            name="status"
            value={d.filters.status}
            required={false}
          >
            <option value="">All statuses</option>
            {["planned", "active", "on_hold", "completed", "cancelled"].map(
              (s) => (
                <option key={s} value={s}>
                  {statusLabels[s]}
                </option>
              ),
            )}
          </Choice>
          <Choice
            label="Project Manager"
            name="managerId"
            value={d.filters.managerId}
            required={false}
          >
            <option value="">All Managers</option>
            {d.managers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Choice>
          <div className="flex flex-wrap gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="overdue"
                value="yes"
                defaultChecked={d.filters.overdue}
              />
              Overdue work
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="blocked"
                value="yes"
                defaultChecked={d.filters.blocked}
              />
              Blocked work
            </label>
          </div>
          {d.filters.target && (
            <input type="hidden" name="target" value={d.filters.target} />
          )}
          <Button type="submit" variant="outline">
            Apply project filters
          </Button>
          <Link className="inline-block py-3 text-sm underline" href="/reports">
            Clear all filters
          </Link>
        </form>
        {d.filters.projectId && (
          <p className="mt-3 text-sm">Showing one project.</p>
        )}
        {d.filters.target && (
          <p className="mt-3 text-sm">
            Showing projects overdue or due in the next seven days.
          </p>
        )}
      </section>
      <nav aria-label="Report views" className="flex flex-wrap gap-3">
        <Button asChild variant={d.view === "projects" ? "default" : "outline"}>
          <Link href={href({ view: "projects", employeeId: "" })}>
            Delivery overview
          </Link>
        </Button>
        <Button asChild variant={d.view === "tasks" ? "default" : "outline"}>
          <Link href={taskLink("open")}>Task records</Link>
        </Button>
        <Button asChild variant={d.view === "workload" ? "default" : "outline"}>
          <Link href={href({ view: "workload", employeeId: "" })}>
            Employee workload
          </Link>
        </Button>
      </nav>
      {d.view === "tasks" ? (
        <section aria-label="Report task records" className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">
              {filterNames[d.taskFilter]} ({d.tasks.total})
            </h2>
            <div className="flex flex-wrap gap-3 text-sm">
              {[
                "open",
                "overdue",
                "reviews",
                "blockers",
                "management",
                "completed",
                "all",
              ].map((f) => (
                <Link key={f} className="underline" href={taskLink(f)}>
                  {filterNames[f]}
                </Link>
              ))}
            </div>
          </div>
          {d.employeeId && (
            <p className="mt-3 text-sm">Showing one employee.</p>
          )}
          {taskRows(d.tasks.rows)}
          {!d.tasks.rows.length && (
            <p className="py-4 text-sm text-muted-foreground">
              No matching tasks.
            </p>
          )}
          {pagination(d.tasks, "taskPage", "Report task records")}
        </section>
      ) : null}
      {d.view === "projects" && (
        <>
          <section aria-label="Management attention" className={card}>
            <h2 className="text-xl font-semibold">
              {head ? "Management responsibilities" : "Needs management action"}{" "}
              ({d.attention.total})
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {head
                ? "Tasks waiting on a project Manager."
                : "Tasks waiting on you."}
            </p>
            <div className="my-4 flex flex-wrap gap-3 text-sm">
              <Link className="underline" href={taskLink("overdue")}>
                Overdue ({d.totals.overdue})
              </Link>
              <Link className="underline" href={taskLink("reviews")}>
                Pending reviews ({d.totals.reviews})
              </Link>
              <Link className="underline" href={taskLink("blockers")}>
                Open blockers ({d.totals.blockers})
              </Link>
              <Link className="underline" href={taskLink("management")}>
                Assignment issues
              </Link>
            </div>
            {taskRows(d.attention.rows)}
            {!d.attention.rows.length && (
              <p className="py-3 text-sm text-muted-foreground">
                Nothing is waiting on a Manager.
              </p>
            )}
            {pagination(d.attention, "attentionPage", "Management attention")}
          </section>
          <section aria-label="Approaching targets" className={card}>
            <h2 className="text-lg font-semibold">Delivery watch</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Projects and milestones overdue or due in the next seven days.
            </p>
            <ul className="mt-4 space-y-3">
              {d.targets.projects.map((p) => (
                <li key={p.id} className="text-sm">
                  <Link className="underline" href={`/projects/${p.id}`}>
                    {p.name}
                  </Link>{" "}
                  · Target {formatCalendarDate(p.targetDate)} ·{" "}
                  {p.targetDate.slice(0, 10) < d.today ? "Overdue" : "Due soon"}
                </li>
              ))}
            </ul>
            {d.targets.projectTotal > 0 ? (
              <Link
                className="mt-4 inline-block text-sm underline"
                href={href({
                  view: "projects",
                  target: "watch",
                  employeeId: "",
                })}
              >
                All upcoming project targets ({d.targets.projectTotal})
              </Link>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                Nothing due in the next seven days.
              </p>
            )}
            <details className="mt-4">
              <summary className="cursor-pointer py-2 text-sm font-medium">
                Milestone targets ({d.targets.milestones.total})
              </summary>
              <ul className="mt-3 space-y-3">
                {d.targets.milestones.rows.map((m) => (
                  <li key={m.id} className="text-sm">
                    <Link
                      className="underline"
                      href={`/projects/${m.projectId}#milestone-${m.id}`}
                    >
                      {m.name}
                    </Link>{" "}
                    · {m.projectName} · Target{" "}
                    {formatCalendarDate(m.targetDate)} ·{" "}
                    {m.targetDate.slice(0, 10) < d.today
                      ? "Overdue"
                      : "Due soon"}
                  </li>
                ))}
              </ul>
              {pagination(
                d.targets.milestones,
                "milestonePage",
                "Milestone targets",
              )}
            </details>
          </section>
          <section aria-label="Project delivery" className={card}>
            <h2 className="text-xl font-semibold">
              Project delivery ({stats.total})
            </h2>
            <div
              className="overflow-x-auto rounded-lg border border-border"
              role="region"
              aria-label="Project delivery table"
              tabIndex={0}
            >
              <table className="w-full min-w-[1000px] border-collapse">
                <caption className="sr-only">Project delivery</caption>
                <thead className="bg-muted">
                  <tr>
                    {[
                      "Project",
                      "Manager",
                      "Status",
                      "Target date",
                      "Completion",
                      "Open",
                      "Completed",
                      "Overdue",
                      "Blockers",
                    ].map((x) => (
                      <th key={x} scope="col" className={cell}>
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stats.rows.map((p) => (
                    <tr key={p.id}>
                      <th
                        scope="row"
                        className={`${cell} min-w-40 font-medium`}
                      >
                        <Link className="underline" href={`/projects/${p.id}`}>
                          {p.name}
                        </Link>
                      </th>
                      <td className={cell}>{p.manager.name}</td>
                      <td className={cell}>
                        <Badge>{statusLabels[p.status]}</Badge>
                      </td>
                      <td className={`${cell} whitespace-nowrap`}>
                        {formatCalendarDate(p.targetDate)}
                      </td>
                      <td className={`${cell} min-w-40`}>
                        {p.completion === null ? (
                          <span>No tasks</span>
                        ) : (
                          <>
                            <progress
                              className="h-2 w-full accent-primary"
                              value={p.completion}
                              max={100}
                              aria-label={`Task completion for ${p.name}`}
                            />
                            <span className="block text-xs">
                              {p.completion}% · {p.leafCompleted}/{p.leafTotal}{" "}
                              tasks
                            </span>
                          </>
                        )}
                      </td>
                      <td className={cell}>
                        <Link
                          className="underline"
                          href={taskLink("open", { projectId: p.id })}
                        >
                          {p.open}
                        </Link>
                      </td>
                      <td className={cell}>
                        <Link
                          className="underline"
                          href={taskLink("completed", { projectId: p.id })}
                        >
                          {p.completed}
                        </Link>
                      </td>
                      <td className={cell}>
                        <Link
                          className="underline"
                          href={taskLink("overdue", { projectId: p.id })}
                        >
                          {p.overdue}
                        </Link>
                      </td>
                      <td className={cell}>
                        <Link
                          className="underline"
                          href={taskLink("blockers", { projectId: p.id })}
                        >
                          {p.blockers}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!stats.rows.length && (
              <p className="mt-4 text-sm text-muted-foreground">
                No projects match the permitted scope and filters.
              </p>
            )}
            {pagination(stats, "projectPage", "Project delivery")}
          </section>
          <details>
            <summary className="cursor-pointer py-3 font-semibold">
              Employee workload ({d.workload.total})
            </summary>
            <div className="mt-3">{workload}</div>
          </details>
        </>
      )}
      {d.view === "workload" && workload}
    </div>
  );
}

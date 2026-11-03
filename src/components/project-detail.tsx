"use client";
import Link from "next/link";
import { assignmentLabels } from "@/lib/assignment-rules";
import { formatWorkTime } from "@/lib/work-time-rules";
import type { ProjectView } from "@/lib/projects";
import {
  taskActionLabels,
  priorityLabels,
  taskStatusLabels,
} from "@/lib/task-rules";
import {
  projectStatuses,
  milestoneStatuses,
  statusLabels,
  formatCalendarDate,
  isOverdue,
  isClosed,
  projectActionLabels,
  organizationTimeZone,
} from "@/lib/project-rules";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Field,
  Choice,
  projectFormData,
  useProjectSave,
} from "./project-fields";
type Milestone = ProjectView["project"]["milestones"][number];
const card = "rounded-xl border border-border bg-white p-5 sm:p-6";
export function ProjectDetail({
  data,
  tasks,
}: {
  data: ProjectView;
  tasks?: React.ReactNode;
}) {
  const { project: p, canManage, canTransfer } = data;
  const { save, pending, feedback } = useProjectSave();
  const mutate = (body: object, message: string) =>
    save(`/api/projects/${p.id}`, { version: p.version, ...body }, message);
  function milestoneForm(m?: Milestone) {
    return (
      <form
        key={`${m?.id ?? "new"}-${p.version}`}
        aria-label={m ? `Edit milestone ${m.name}` : "Create milestone"}
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const values = new FormData(form);
          await mutate(
            {
              action: "milestone",
              ...(m ? { milestoneId: m.id } : {}),
              milestone: {
                name: values.get("name"),
                description: values.get("description"),
                targetDate: values.get("targetDate"),
                status: values.get("status"),
                acceptanceCriteria: values.get("acceptanceCriteria"),
                required: values.get("required") === "on",
                cancellationReason: values.get("cancellationReason") || null,
              },
            },
            m ? "Milestone updated." : "Milestone created.",
          );
        }}
      >
        <fieldset disabled={pending} className="contents">
          <div className="sm:col-span-2">
            <Field
              label="Milestone name"
              name="name"
              value={m?.name}
              required
            />
          </div>
          <Field
            label="Target date"
            name="targetDate"
            type="date"
            value={m?.targetDate.slice(0, 10)}
            required
          />
          <Choice
            label="Milestone status"
            name="status"
            value={m?.status ?? "planned"}
          >
            {milestoneStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabels[s]}
              </option>
            ))}
          </Choice>
          <div className="sm:col-span-2">
            <Field
              label="Description"
              name="description"
              value={m?.description}
              maxLength={3000}
              multiline
            />
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Acceptance criteria / Definition of Done"
              name="acceptanceCriteria"
              value={m?.acceptanceCriteria}
              multiline
              maxLength={5000}
            />
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Cancellation reason (required when cancelled)"
              name="cancellationReason"
              value={m?.cancellationReason}
              multiline
              maxLength={1000}
            />
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
            <input
              name="required"
              type="checkbox"
              defaultChecked={m?.required ?? true}
              className="size-4 accent-primary"
            />
            Required for project completion
          </label>
          <div className="sm:col-span-2">
            <Button type="submit">
              {m ? "Save milestone" : "Create milestone"}
            </Button>
          </div>
        </fieldset>
      </form>
    );
  }
  async function move(index: number, delta: number) {
    const ids = p.milestones.map((m) => m.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    await mutate(
      { action: "reorder", milestoneIds: ids },
      "Milestones reordered.",
    );
  }
  return (
    <div className="space-y-6">
      <header>
        <div className="mb-3 flex flex-wrap gap-2">
          <Badge>{statusLabels[p.status]}</Badge>
          {isOverdue(p.targetDate, p.status) && <Badge>Overdue</Badge>}
        </div>
        <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">
          {p.name}
        </h1>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
          {p.description || "No description added."}
        </p>
      </header>
      {feedback}
      <section aria-label="Project information" className={card}>
        <dl className="grid gap-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Project manager", p.manager.name],
            ["Start date", formatCalendarDate(p.startDate)],
            ["Target completion", formatCalendarDate(p.targetDate)],
            ["Created by", p.creator.name],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-xs text-muted-foreground">
          Deadlines are calendar dates in {organizationTimeZone}. A deadline
          becomes overdue the following day.
        </p>
      </section>
      {isClosed(p.status) && (
        <p className="rounded-lg bg-accent p-4 text-sm">
          This project is retained as read-only history. Reopening is not
          supported.
        </p>
      )}
      {canManage && (
        <details className={card}>
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Edit project details
          </summary>
          <form
            key={p.version}
            aria-label="Edit project details"
            className="mt-4 grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              await mutate(
                { action: "edit", ...projectFormData(e.currentTarget) },
                "Project updated.",
              );
            }}
          >
            <fieldset disabled={pending} className="contents">
              <div className="sm:col-span-2">
                <Field
                  label="Project name"
                  name="name"
                  value={p.name}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <Field
                  label="Description"
                  name="description"
                  value={p.description}
                  multiline
                  maxLength={5000}
                />
              </div>
              <Field
                label="Start date (optional)"
                name="startDate"
                type="date"
                value={p.startDate?.slice(0, 10)}
              />
              <Field
                label="Target completion date"
                name="targetDate"
                type="date"
                value={p.targetDate.slice(0, 10)}
                required
              />
              <div className="sm:col-span-2">
                <Button type="submit">Save project</Button>
              </div>
            </fieldset>
          </form>
        </details>
      )}
      {(canManage || canTransfer) && (
        <section aria-label="Project actions" className={card}>
          <h2 className="mb-4 text-lg font-semibold">Project actions</h2>
          <div className="grid gap-6 lg:grid-cols-2">
            {canManage && (
              <form
                key={`status-${p.version}`}
                aria-label="Change project status"
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await mutate(
                    {
                      action: "status",
                      status: new FormData(e.currentTarget).get("status"),
                    },
                    "Project status updated.",
                  );
                }}
              >
                <fieldset disabled={pending} className="space-y-3">
                  <Choice label="Project status" name="status" value={p.status}>
                    {projectStatuses.map((s) => (
                      <option key={s} value={s}>
                        {statusLabels[s]}
                      </option>
                    ))}
                  </Choice>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Completion requires all required milestones to be delivered.
                    Complete or cancel open milestones before cancelling a
                    project. These closing actions are permanent.
                  </p>
                  <Button type="submit" variant="outline">
                    Update status
                  </Button>
                </fieldset>
              </form>
            )}
            {canTransfer && (
              <form
                key={`transfer-${p.version}`}
                aria-label="Transfer project management"
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await mutate(
                    {
                      action: "transfer",
                      managerId: new FormData(e.currentTarget).get("managerId"),
                    },
                    "Project management transferred.",
                  );
                }}
              >
                <fieldset disabled={pending} className="space-y-3">
                  <Choice label="New project manager" name="managerId">
                    <option value="">Choose a Manager</option>
                    {data.managers
                      .filter((m) => m.id !== p.managerId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </Choice>
                  <p className="text-xs leading-5 text-muted-foreground">
                    The incoming Manager becomes a member. The previous Manager
                    remains a member and loses editing authority immediately.
                  </p>
                  <Button type="submit" variant="outline">
                    Transfer management
                  </Button>
                </fieldset>
              </form>
            )}
          </div>
        </section>
      )}
      <section aria-label="Project members" className={card}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Project members</h2>
          <Badge>{p.members.length}</Badge>
        </div>
        <ul className="divide-y divide-border">
          {p.members.map((m) => (
            <li
              key={m.userId}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <span className="min-w-0 break-words">
                {m.user.name}
                {m.userId === p.managerId ? " · Project manager" : ""}
                {m.user.banned ? " · Account inactive" : ""}
              </span>
              {canManage && m.userId !== p.managerId && (
                <Button
                  disabled={pending}
                  variant="ghost"
                  aria-label={`Remove ${m.user.name} from project`}
                  onClick={() =>
                    mutate(
                      { action: "remove_member", userId: m.userId },
                      "Project member removed.",
                    )
                  }
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
        {canManage && (
          <form
            key={`members-${p.version}`}
            aria-label="Add project member"
            className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              await mutate(
                {
                  action: "add_member",
                  userId: new FormData(e.currentTarget).get("userId"),
                },
                "Project member added.",
              );
            }}
          >
            <fieldset disabled={pending} className="contents">
              <div className="min-w-0 flex-1">
                <Choice label="Add project member" name="userId">
                  <option value="">Choose a person</option>
                  {data.people
                    .filter((u) => !p.members.some((m) => m.userId === u.id))
                    .map((u) => (
                      <option value={u.id} key={u.id}>
                        {u.name}
                      </option>
                    ))}
                </Choice>
              </div>
              <Button type="submit" variant="outline">
                Add member
              </Button>
            </fieldset>
          </form>
        )}
      </section>
      {tasks}
      <section aria-label="Milestones" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Milestones</h2>
          <span className="text-xs text-muted-foreground">
            Delivery checkpoints
          </span>
        </div>
        {canManage && (
          <details className={card}>
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Add a milestone
            </summary>
            {milestoneForm()}
          </details>
        )}
        {p.milestones.length === 0 && (
          <p className={`${card} text-sm text-muted-foreground`}>
            No milestones defined yet.
          </p>
        )}
        {p.milestones.map((m, index) => (
          <article
            key={m.id}
            id={`milestone-${m.id}`}
            className={`${card} scroll-mt-5`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="mb-2 text-xs text-muted-foreground">
                  Checkpoint {index + 1} ·{" "}
                  {m.required ? "Required" : "Optional"}
                </p>
                <h3 className="break-words font-semibold">{m.name}</h3>
              </div>
              <Badge>{statusLabels[m.status]}</Badge>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Target: {formatCalendarDate(m.targetDate)}
              {isOverdue(m.targetDate, m.status) ? " · Overdue" : ""}
            </p>
            <Link
              className="mt-3 inline-block text-sm text-primary underline underline-offset-4"
              href={`?taskMilestone=${m.id}#tasks`}
            >
              View milestone tasks
            </Link>
            {m.description && (
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">
                {m.description}
              </p>
            )}
            {m.acceptanceCriteria && (
              <div className="mt-4 rounded-lg bg-muted p-4">
                <h4 className="text-xs font-semibold">Definition of Done</h4>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">
                  {m.acceptanceCriteria}
                </p>
              </div>
            )}
            {m.cancellationReason && (
              <p className="mt-3 whitespace-pre-wrap break-words text-sm">
                Cancellation reason: {m.cancellationReason}
              </p>
            )}
            {canManage && (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    disabled={pending || index === 0}
                    aria-label={`Move ${m.name} up`}
                    onClick={() => move(index, -1)}
                  >
                    Up
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={pending || index === p.milestones.length - 1}
                    aria-label={`Move ${m.name} down`}
                    onClick={() => move(index, 1)}
                  >
                    Down
                  </Button>
                </div>
                <details className="mt-4 border-t border-border pt-4">
                  <summary className="cursor-pointer text-sm font-medium text-primary">
                    Edit milestone {m.name}
                  </summary>
                  {milestoneForm(m)}
                </details>
              </>
            )}
          </article>
        ))}
      </section>
      <section aria-label="Project history" className={card}>
        <h2 className="mb-4 text-lg font-semibold">Project history</h2>
        <ol className="space-y-5">
          {data.history.map((h) => (
            <li key={h.id} className="border-l-2 border-border pl-4">
              <p className="text-sm font-medium">
                {projectActionLabels[h.action] ??
                  taskActionLabels[h.action] ??
                  h.action}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {h.actor.name} ·{" "}
                <time dateTime={h.createdAt}>
                  {new Intl.DateTimeFormat("en-IN", {
                    timeZone: organizationTimeZone,
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(h.createdAt))}{" "}
                  IST
                </time>
              </p>
              <HistoryDetails details={h.details as Record<string, unknown>} />
            </li>
          ))}
        </ol>
        <nav
          aria-label="History pagination"
          className="mt-5 flex justify-between gap-3"
        >
          {data.historyPage > 1 ? (
            <Button asChild variant="outline">
              <Link href={`?historyPage=${data.historyPage - 1}`}>
                Previous history
              </Link>
            </Button>
          ) : (
            <span />
          )}
          {data.hasMoreHistory && (
            <Button asChild variant="outline">
              <Link href={`?historyPage=${data.historyPage + 1}`}>
                Next history
              </Link>
            </Button>
          )}
        </nav>
      </section>
    </div>
  );
}
export function HistoryDetails({
  details: d,
}: {
  details: Record<string, unknown>;
}) {
  const previous = d.previous as Record<string, unknown> | null;
  const next = d.next as Record<string, unknown> | null;
  const changed =
    previous && next && !Array.isArray(next)
      ? Object.keys(next).filter(
          (k) =>
            !k.endsWith("Id") &&
            JSON.stringify(previous[k]) !== JSON.stringify(next[k]),
        )
      : [];
  return (
    <div className="mt-2 space-y-1 break-words text-xs leading-5 text-muted-foreground">
      {typeof d.name === "string" && <p>{d.name}</p>}
      {typeof d.reason === "string" && <p>Reason: {d.reason}</p>}
      {typeof d.note === "string" && (
        <p className="whitespace-pre-wrap">{d.note}</p>
      )}
      {d.managerOverride === true && <p>Manager override recorded.</p>}
      {typeof d.resolverName === "string" && <p>Resolver: {d.resolverName}</p>}
      {d.onBehalf === true && (
        <p>Reported by the Manager on behalf of the task.</p>
      )}
      {typeof d.previousManagerName === "string" && (
        <p>
          {d.previousManagerName} → {String(d.managerName)}
        </p>
      )}
      {typeof d.previousStatus === "string" && (
        <p>
          {statusLabels[d.previousStatus]} → {statusLabels[String(d.status)]}
        </p>
      )}
      {changed.map((k) => (
        <p key={k}>
          {(
            {
              name: "Name",
              description: "Description",
              startDate: "Start date",
              targetDate: "Target date",
              status: "Status",
              required: "Required",
              acceptanceCriteria: "Definition of Done",
              cancellationReason: "Cancellation reason",
              title: "Title",
              priority: "Priority",
              dueDate: "Due date",
              estimatedHours: "Estimated hours",
              milestone: "Milestone",
              assignmentStatus: "Assignment status",
              assigneeName: "Assignee / accountable owner",
              reviewerName: "Reviewer",
              resolverName: "Resolver",
              assignedByName: "Assigned by",
              assignedAt: "Assignment date",
              acknowledgedAt: "Acknowledgement date",
              rejectionReason: "Rejection reason",
              completedAt: "Completion date",
              timerState: "Timer state",
              recordedMilliseconds: "Recorded active duration",
              effectiveMilliseconds: "Effective active duration",
              startedAt: "Started",
              stoppedAt: "Stopped",
            } as Record<string, string>
          )[k] ?? k}
          : {historyValue(k, previous![k])} → {historyValue(k, next![k])}
        </p>
      ))}
    </div>
  );
}
function historyValue(key: string, value: unknown) {
  if (value === null || value === undefined) return "Not set";
  if (key === "recordedMilliseconds" || key === "effectiveMilliseconds")
    return formatWorkTime(Number(value));
  if (key === "timerState")
    return String(value).slice(0, 1).toUpperCase() + String(value).slice(1);
  if (key === "assignmentStatus")
    return assignmentLabels[String(value)] ?? String(value);
  if (
    key === "assignedAt" ||
    key === "acknowledgedAt" ||
    key === "completedAt" ||
    key === "startedAt" ||
    key === "stoppedAt"
  )
    return (
      new Intl.DateTimeFormat("en-IN", {
        timeZone: organizationTimeZone,
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(String(value))) + " IST"
    );
  if (key.endsWith("Date")) return formatCalendarDate(String(value));
  if (key === "priority") return priorityLabels[String(value)] ?? String(value);
  if (key === "status")
    return (
      statusLabels[String(value)] ??
      taskStatusLabels[String(value)] ??
      String(value)
    );
  return String(value);
}

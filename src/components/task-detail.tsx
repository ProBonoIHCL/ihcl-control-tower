"use client";
import Link from "next/link";
import type { TaskView } from "@/lib/tasks";
import {
  priorityLabels,
  taskDisplayStatus,
  isTaskOverdue,
} from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { Field, useProjectSave } from "./project-fields";
import { TaskForm } from "./task-form";
import { TaskRows } from "./project-tasks";
import { TaskActivity } from "./task-activity";
import { TaskAssignment } from "./task-assignment";
import { TaskLifecycle } from "./task-lifecycle";
import { TaskWorkTimer } from "./work-timer";
import { TaskBlockers } from "./task-blockers";
import { Badge, PriorityBadge, StatusBadge } from "./ui/badge";
import {
  CalendarDays,
  ChevronRight,
  FileText,
  FolderKanban,
  Scale,
  SquareCheckBig,
} from "lucide-react";
import { Button } from "./ui/button";
const card =
  "rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)] sm:p-6";
export function TaskDetail({ data }: { data: TaskView }) {
  const { task: t, project: p, canManage } = data;
  const { save, pending, feedback } = useProjectSave();
  const path = `/api/projects/${p.id}/tasks/${t.id}`;
  const overdue = isTaskOverdue(t.dueDate, t.status);
  const createdAt = new Intl.DateTimeFormat("en-IN", {
    timeZone: organizationTimeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(t.createdAt));
  const details: [string, React.ReactNode][] = [
    ["Status", <StatusBadge key="s" label={taskDisplayStatus(t)} />],
    ["Priority", <PriorityBadge key="p" label={priorityLabels[t.priority]} />],
    ["Due date", formatCalendarDate(t.dueDate)],
    [
      "Estimated effort",
      t.estimatedHours !== null ? `${t.estimatedHours} hours` : "Not set",
    ],
    ["Created by", t.creator.name],
    ["Created", `${createdAt} IST`],
  ];
  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link className="hover:text-foreground" href="/projects">
              Projects
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li className="min-w-0">
            <Link
              className="break-words hover:text-foreground"
              href={`/projects/${p.id}#tasks`}
            >
              {p.name}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li
            aria-current="page"
            className="min-w-0 break-words font-medium text-foreground"
          >
            {t.title}
          </li>
        </ol>
      </nav>
      <header className="space-y-4 border-b border-border pb-6">
        <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
          {t.title}
        </h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <FolderKanban className="size-4" aria-hidden="true" />
            <Link
              className="break-words text-foreground underline underline-offset-4"
              href={`/projects/${p.id}`}
            >
              {p.name}
            </Link>
          </span>
          <span>
            Milestone:{" "}
            {t.milestone ? (
              <Link
                className="break-words text-foreground underline underline-offset-4"
                href={`/projects/${p.id}#milestone-${t.milestone.id}`}
              >
                {t.milestone.name}
              </Link>
            ) : (
              "None"
            )}
          </span>
          {t.parent && (
            <span>
              Parent:{" "}
              <Link
                className="break-words text-foreground underline underline-offset-4"
                href={`/projects/${p.id}/tasks/${t.parent.id}`}
              >
                {t.parent.title}
              </Link>
            </span>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={taskDisplayStatus(t)} />
          <PriorityBadge label={priorityLabels[t.priority]} />
          {t.parentTaskId && <Badge>Subtask</Badge>}
          {t.blocker && <Badge tone="red">Blocked</Badge>}
          {overdue && <Badge tone="red">Overdue</Badge>}
          <span className="ml-1 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarDays className="size-4" aria-hidden="true" />
            Due {formatCalendarDate(t.dueDate)}
          </span>
        </div>
      </header>
      <section
        aria-label="Whose court?"
        className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-primary/15 bg-accent px-5 py-4"
      >
        <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <Scale
            className="size-6 text-primary"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          Whose court?
        </h2>
        <p className="flex items-center gap-3 border-primary/20 sm:border-l sm:pl-6">
          <span className="sr-only">Next action:</span>
          <span>
            <span
              className="block text-xs text-muted-foreground"
              aria-hidden="true"
            >
              Next action
            </span>
            <span className="block text-base font-semibold">
              {t.actionOwner?.name ?? "None"}
            </span>
          </span>
        </p>
      </section>
      {feedback}
      {t.status === "cancelled" && (
        <p className="whitespace-pre-wrap break-words rounded-lg bg-muted p-4 text-sm">
          Cancelled tasks are read-only. Reason: {t.cancellationReason}
        </p>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <section aria-label="Description" className={card}>
            <h2 className="mb-3 flex items-center gap-2.5 text-lg font-semibold tracking-tight">
              <FileText
                className="size-5 text-muted-foreground"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              Description
            </h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-6">
              {t.description || (
                <span className="text-muted-foreground">
                  No description added.
                </span>
              )}
            </p>
          </section>
          <TaskLifecycle data={data} />
          <TaskBlockers data={data} />
          {canManage && (
            <details className={card}>
              <summary className="cursor-pointer text-sm font-semibold text-primary">
                Edit task details
              </summary>
              <TaskForm
                key={p.version}
                label="Edit task"
                button="Save task"
                values={t}
                milestones={data.milestones}
                pending={pending}
                onSave={(input) =>
                  save(
                    path,
                    { action: "edit", version: p.version, ...input },
                    "Task updated.",
                  )
                }
              />
            </details>
          )}
          {!t.parentTaskId && (
            <section aria-label="Subtasks" className="space-y-4">
              <h2 className="text-xl font-semibold">Subtasks</h2>
              {canManage && (
                <details className={card}>
                  <summary className="cursor-pointer text-sm font-semibold text-primary">
                    Add a subtask
                  </summary>
                  <TaskForm
                    key={p.version}
                    label="Create subtask"
                    button="Create subtask"
                    values={{ milestoneId: t.milestoneId }}
                    milestones={data.milestones}
                    pending={pending}
                    onSave={(input) =>
                      save(
                        `/api/projects/${p.id}/tasks`,
                        { version: p.version, parentTaskId: t.id, ...input },
                        "Subtask created.",
                      )
                    }
                  />
                </details>
              )}
              {t.subtasks.length ? (
                <TaskRows tasks={t.subtasks} projectId={p.id} />
              ) : (
                <p className={`${card} text-sm text-muted-foreground`}>
                  No subtasks defined.
                </p>
              )}
            </section>
          )}
          {canManage && (
            <details className={card}>
              <summary className="cursor-pointer text-sm font-semibold">
                Cancel this task
              </summary>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Cancel any open subtasks first. This cannot be undone.
              </p>
              <form
                method="post"
                aria-label="Cancel task"
                className="mt-4 space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await save(
                    path,
                    {
                      action: "cancel",
                      version: p.version,
                      reason: new FormData(e.currentTarget).get("reason"),
                    },
                    "Task cancelled.",
                  );
                }}
              >
                <fieldset disabled={pending} className="space-y-4">
                  <Field
                    label="Cancellation reason"
                    name="reason"
                    required
                    multiline
                    maxLength={1000}
                  />
                  <Button type="submit" variant="outline">
                    Cancel task
                  </Button>
                </fieldset>
              </form>
            </details>
          )}
          <TaskActivity
            key={t.id}
            initial={data.activity}
            projectId={p.id}
            taskId={t.id}
          />
        </div>
        <aside aria-label="Task summary" className="min-w-0 space-y-6">
          <section aria-label="Task information" className={card}>
            <h2 className="mb-2 flex items-center gap-2.5 text-lg font-semibold tracking-tight">
              <SquareCheckBig
                className="size-5 text-muted-foreground"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              Task details
            </h2>
            <dl className="divide-y divide-border text-sm">
              {details.map(([label, value]) => (
                <div
                  key={label}
                  className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 py-2.5"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <TaskAssignment data={data} />
          <TaskWorkTimer
            key={`${p.version}-${data.time.page}`}
            initial={data.time}
          />
        </aside>
      </div>
    </div>
  );
}

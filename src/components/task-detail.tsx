"use client";
import Link from "next/link";
import type { TaskView } from "@/lib/tasks";
import {
  priorityLabels,
  taskDisplayStatus,
  taskActionLabels,
  isTaskOverdue,
} from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { Field, useProjectSave } from "./project-fields";
import { TaskForm } from "./task-form";
import { TaskRows } from "./project-tasks";
import { HistoryDetails } from "./project-detail";
import { TaskAssignment } from "./task-assignment";
import { TaskLifecycle } from "./task-lifecycle";
import { TaskWorkTimer } from "./work-timer";
import { TaskBlockers } from "./task-blockers";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
const card = "rounded-xl border border-border bg-white p-5 sm:p-6";
export function TaskDetail({ data }: { data: TaskView }) {
  const { task: t, project: p, canManage } = data;
  const { save, pending, feedback } = useProjectSave();
  const path = `/api/projects/${p.id}/tasks/${t.id}`;
  return (
    <div className="space-y-6">
      <Link
        className="inline-block text-sm text-primary underline underline-offset-4"
        href={`/projects/${p.id}#tasks`}
      >
        Back to project tasks
      </Link>
      <header>
        <div className="mb-3 flex flex-wrap gap-2">
          <Badge>{taskDisplayStatus(t)}</Badge>
          {t.blocker && <Badge>Blocked</Badge>}
          <Badge>{priorityLabels[t.priority]}</Badge>
          {t.parentTaskId && <Badge>Subtask</Badge>}
          {isTaskOverdue(t.dueDate, t.status) && <Badge>Overdue</Badge>}
        </div>
        <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">
          {t.title}
        </h1>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
          {t.description || "No description added."}
        </p>
      </header>
      {feedback}
      <TaskAssignment data={data} />
      <TaskBlockers data={data} />
      <TaskLifecycle data={data} />
      <TaskWorkTimer
        key={`${p.version}-${data.time.page}`}
        initial={data.time}
      />
      <section aria-label="Task information" className={card}>
        <dl className="grid gap-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="mb-1 text-xs text-muted-foreground">Project</dt>
            <dd>
              <Link
                className="break-words underline underline-offset-4"
                href={`/projects/${p.id}`}
              >
                {p.name}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted-foreground">Milestone</dt>
            <dd>
              {t.milestone ? (
                <Link
                  className="break-words underline underline-offset-4"
                  href={`/projects/${p.id}#milestone-${t.milestone.id}`}
                >
                  {t.milestone.name}
                </Link>
              ) : (
                "No milestone"
              )}
            </dd>
          </div>
          {[
            ["Due date", formatCalendarDate(t.dueDate)],
            [
              "Estimated effort",
              t.estimatedHours !== null
                ? `${t.estimatedHours} hours`
                : "Not set",
            ],
            ["Created by", t.creator.name],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
          <div>
            <dt className="mb-1 text-xs text-muted-foreground">Created</dt>
            <dd>
              <time dateTime={t.createdAt}>
                {new Intl.DateTimeFormat("en-IN", {
                  timeZone: organizationTimeZone,
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(t.createdAt))}{" "}
                IST
              </time>
            </dd>
          </div>
        </dl>
        {t.parent && (
          <p className="mt-5 break-words text-sm">
            Parent task:{" "}
            <Link
              className="underline underline-offset-4"
              href={`/projects/${p.id}/tasks/${t.parent.id}`}
            >
              {t.parent.title}
            </Link>
          </p>
        )}
      </section>
      {t.status === "cancelled" && (
        <p className="whitespace-pre-wrap break-words rounded-lg bg-accent p-4 text-sm">
          Cancelled tasks are read-only. Reason: {t.cancellationReason}
        </p>
      )}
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
            Cancellation retains this record and makes it read-only. Cancel any
            open subtasks individually first.
          </p>
          <form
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
      <section aria-label="Task history" className={card}>
        <h2 className="mb-4 text-lg font-semibold">Task history</h2>
        <ol className="space-y-5">
          {data.history.map((h) => (
            <li key={h.id} className="border-l-2 border-border pl-4">
              <p className="text-sm font-medium">
                {taskActionLabels[h.action] ?? h.action}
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
          aria-label="Task history pagination"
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

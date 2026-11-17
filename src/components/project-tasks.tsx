"use client";
import Link from "next/link";
import type { TaskList } from "@/lib/tasks";
import {
  taskPriorities,
  taskStatuses,
  priorityLabels,
  taskStatusLabels,
  taskDisplayStatus,
  isTaskOverdue,
} from "@/lib/task-rules";
import { formatCalendarDate } from "@/lib/project-rules";
import { assignmentLabels } from "@/lib/assignment-rules";
import { Field, Choice, useProjectSave } from "./project-fields";
import { TaskForm } from "./task-form";
import { Button } from "./ui/button";
import { Badge, StatusBadge } from "./ui/badge";
import { Person } from "./ui/avatar";
import { priorityMarker } from "./work-ui";
export function TaskRows({
  tasks,
  projectId,
}: {
  tasks: TaskList["tasks"];
  projectId: string;
}) {
  const grid =
    "@3xl:grid @3xl:grid-cols-[minmax(0,2.2fr)_minmax(6.5rem,0.9fr)_minmax(8.5rem,1.1fr)_minmax(8rem,1.1fr)] @3xl:items-center @3xl:gap-4";
  return (
    <div className="@container rounded-xl border border-border bg-white px-5 shadow-[var(--shadow-card)]">
      <div
        aria-hidden="true"
        className={`hidden border-b border-border py-3 text-xs font-medium text-muted-foreground ${grid}`}
      >
        <span>Task</span>
        <span>Due date</span>
        <span>Status</span>
        <span>Next action</span>
      </div>
      <div className="divide-y divide-border">
        {tasks.map((t) => (
          <article
            key={t.id}
            className={`space-y-3 py-4 @3xl:space-y-0 ${grid}`}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={`mt-1.5 size-2.5 shrink-0 rounded-sm ${priorityMarker(t.priority)}`}
                title={`${priorityLabels[t.priority]} priority`}
              />
              <div className="min-w-0">
                <h3 className="break-words text-sm font-semibold">
                  <Link
                    className="hover:underline"
                    href={`/projects/${projectId}/tasks/${t.id}`}
                  >
                    {t.title}
                  </Link>
                </h3>
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  <span>{priorityLabels[t.priority]} priority</span>
                  {t.milestone && (
                    <Link
                      className="hover:underline"
                      href={`/projects/${projectId}#milestone-${t.milestone.id}`}
                    >
                      · {t.milestone.name}
                    </Link>
                  )}
                  {t.parent && (
                    <Link
                      className="break-words hover:underline"
                      href={`/projects/${projectId}/tasks/${t.parent.id}`}
                    >
                      · Parent: {t.parent.title}
                    </Link>
                  )}
                  {t._count.subtasks > 0 && (
                    <span>
                      · {t._count.subtasks} subtask
                      {t._count.subtasks === 1 ? "" : "s"}
                    </span>
                  )}
                  {t.estimatedHours !== null && (
                    <span>· {t.estimatedHours} h estimated</span>
                  )}
                </p>
              </div>
            </div>
            <div className="text-sm">
              <span className="text-muted-foreground @3xl:hidden">Due </span>
              {formatCalendarDate(t.dueDate)}
              {isTaskOverdue(t.dueDate, t.status) && (
                <span className="block text-xs font-semibold text-[var(--tone-red-fg)]">
                  Overdue
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge label={taskDisplayStatus(t)} />
              {t.assignmentStatus !== "accepted" && (
                <StatusBadge label={assignmentLabels[t.assignmentStatus]} />
              )}
              {t.parentTaskId && <Badge>Subtask</Badge>}
              {t.blocker && <Badge tone="red">Blocked</Badge>}
            </div>
            <div className="min-w-0 text-sm">
              <span className="sr-only">Next action: </span>
              {t.actionOwner ? (
                <Person name={t.actionOwner.name} />
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
              <span className="mt-1 block truncate text-xs text-muted-foreground">
                Assignee: {t.assignee?.name ?? "Unassigned"}
              </span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
export function ProjectTasks({ data }: { data: TaskList }) {
  const { save, pending, feedback } = useProjectSave();
  const p = data.project;
  const q = data.query;
  const base = `/projects/${p.id}`;
  const pageLink = (page: number) =>
    `${base}?${new URLSearchParams({ ...q, taskPage: String(page) })}#tasks`;
  return (
    <section
      id="tasks"
      aria-label="Project tasks"
      className="scroll-mt-5 space-y-4"
    >
      <h2 className="text-xl font-semibold">Tasks</h2>
      {feedback}
      {data.canManage && (
        <details className="rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Create a task
          </summary>
          <TaskForm
            key={p.version}
            label="Create task"
            button="Create task"
            milestones={data.milestones}
            pending={pending}
            onSave={(input) =>
              save(
                `/api/projects/${p.id}/tasks`,
                { version: p.version, ...input },
                "Task created.",
                "task",
              )
            }
          />
        </details>
      )}
      <form
        aria-label="Filter project tasks"
        action={`${base}#tasks`}
        className="grid items-end gap-3 rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)] sm:grid-cols-2 xl:grid-cols-3"
      >
        <Field
          label="Search tasks"
          name="taskQ"
          value={q.taskQ}
          maxLength={160}
        />
        <Choice
          label="Task status filter"
          name="taskStatus"
          value={q.taskStatus}
          required={false}
        >
          <option value="">All statuses</option>
          {taskStatuses.map((s) => (
            <option key={s} value={s}>
              {taskStatusLabels[s]}
            </option>
          ))}
        </Choice>
        <Choice
          label="Task priority filter"
          name="taskPriority"
          value={q.taskPriority}
          required={false}
        >
          <option value="">All priorities</option>
          {taskPriorities.map((s) => (
            <option key={s} value={s}>
              {priorityLabels[s]}
            </option>
          ))}
        </Choice>
        <Choice
          label="Task milestone filter"
          name="taskMilestone"
          value={q.taskMilestone}
          required={false}
        >
          <option value="">All milestones</option>
          <option value="none">No milestone</option>
          {data.milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Choice>
        <Choice label="Sort tasks" name="taskSort" value={q.taskSort || "due"}>
          <option value="due">Due date · earliest first</option>
          <option value="priority">Priority · highest first</option>
        </Choice>
        <Choice
          label="Blocked filter"
          name="taskBlocked"
          value={q.taskBlocked}
          required={false}
        >
          <option value="">All conditions</option>
          <option value="yes">Blocked only</option>
        </Choice>
        <Button type="submit" variant="outline">
          Apply filters
        </Button>
      </form>
      {data.tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-white p-6 text-sm text-muted-foreground">
          No tasks found.
        </p>
      ) : (
        <TaskRows tasks={data.tasks} projectId={p.id} />
      )}
      <nav aria-label="Task pagination" className="flex justify-between gap-3">
        {data.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={pageLink(data.page - 1)}>Previous</Link>
          </Button>
        ) : (
          <span />
        )}
        {data.hasNext && (
          <Button asChild variant="outline">
            <Link href={pageLink(data.page + 1)}>Next</Link>
          </Button>
        )}
      </nav>
    </section>
  );
}

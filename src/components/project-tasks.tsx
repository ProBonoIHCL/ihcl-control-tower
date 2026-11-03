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
import { Badge } from "./ui/badge";
export function TaskRows({
  tasks,
  projectId,
}: {
  tasks: TaskList["tasks"];
  projectId: string;
}) {
  return (
    <div className="space-y-3">
      {tasks.map((t) => (
        <article
          key={t.id}
          className="rounded-xl border border-border bg-white p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="min-w-0 break-words font-semibold">
              <Link
                className="underline-offset-4 hover:underline"
                href={`/projects/${projectId}/tasks/${t.id}`}
              >
                {t.title}
              </Link>
            </h3>
            <div className="flex flex-wrap gap-2">
              <Badge>{priorityLabels[t.priority]}</Badge>
              <Badge>{taskDisplayStatus(t)}</Badge>
              {t.blocker && <Badge>Blocked</Badge>}
              <Badge>{assignmentLabels[t.assignmentStatus]}</Badge>
              {t.parentTaskId && <Badge>Subtask</Badge>}
              {isTaskOverdue(t.dueDate, t.status) && <Badge>Overdue</Badge>}
            </div>
          </div>
          <p className="mt-3 break-words text-sm">
            <strong>Action Required By:</strong>{" "}
            {t.actionOwner?.name ?? "Nobody"}
          </p>
          <p className="mt-2 break-words text-xs text-muted-foreground">
            Assignee / accountable owner: {t.assignee?.name ?? "Unassigned"}
            {t.reviewer ? ` · Reviewer: ${t.reviewer.name}` : ""}
            {t.assignedBy ? ` · Assigned by: ${t.assignedBy.name}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs leading-5 text-muted-foreground">
            <span>Due: {formatCalendarDate(t.dueDate)}</span>
            <span>
              {t.milestone ? (
                <Link
                  className="underline underline-offset-4"
                  href={`/projects/${projectId}#milestone-${t.milestone.id}`}
                >
                  {t.milestone.name}
                </Link>
              ) : (
                "No milestone"
              )}
            </span>
            {t.estimatedHours !== null && (
              <span>Estimated: {t.estimatedHours} h</span>
            )}
            {t.parent && (
              <Link
                className="break-words underline underline-offset-4"
                href={`/projects/${projectId}/tasks/${t.parent.id}`}
              >
                Parent: {t.parent.title}
              </Link>
            )}
            {t._count.subtasks > 0 && (
              <span>
                {t._count.subtasks} subtask{t._count.subtasks === 1 ? "" : "s"}
              </span>
            )}
          </div>
        </article>
      ))}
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
      <div>
        <h2 className="text-xl font-semibold">Tasks</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Define planned work, priorities and delivery checkpoints.
        </p>
      </div>
      {feedback}
      {data.canManage && (
        <details className="rounded-xl border border-border bg-white p-5">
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
        className="grid items-end gap-3 rounded-xl border border-border bg-white p-5 sm:grid-cols-2 xl:grid-cols-3"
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
          Apply task filters
        </Button>
      </form>
      {data.tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-white p-6 text-sm text-muted-foreground">
          No tasks match this view. Adjust the filters or create a task when
          authorized.
        </p>
      ) : (
        <TaskRows tasks={data.tasks} projectId={p.id} />
      )}
      <nav aria-label="Task pagination" className="flex justify-between gap-3">
        {data.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={pageLink(data.page - 1)}>Previous tasks</Link>
          </Button>
        ) : (
          <span />
        )}
        {data.hasNext && (
          <Button asChild variant="outline">
            <Link href={pageLink(data.page + 1)}>Next tasks</Link>
          </Button>
        )}
      </nav>
    </section>
  );
}

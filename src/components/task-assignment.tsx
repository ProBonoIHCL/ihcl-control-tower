"use client";
import type { TaskView } from "@/lib/tasks";
import { assignmentLabels } from "@/lib/assignment-rules";
import { organizationTimeZone } from "@/lib/project-rules";
import { Choice, Field, useProjectSave } from "./project-fields";
import { Button } from "./ui/button";
import { StatusBadge } from "./ui/badge";
import { Person } from "./ui/avatar";
import { UserRound } from "lucide-react";
type AcknowledgementProps = {
  projectId: string;
  taskId: string;
  version: number;
  title: string;
};
const assignmentPath = (projectId: string, taskId: string) =>
  `/api/projects/${projectId}/tasks/${taskId}/assignment`;
export function AcceptAssignmentButton({
  projectId,
  taskId,
  version,
  size,
}: AcknowledgementProps & { size?: "sm" }) {
  const { save, pending, feedback } = useProjectSave();
  return (
    <div className="space-y-2">
      {feedback}
      <Button
        size={size}
        disabled={pending}
        onClick={() =>
          save(
            assignmentPath(projectId, taskId),
            { action: "accept", version },
            "Assignment accepted.",
          )
        }
      >
        Accept assignment
      </Button>
    </div>
  );
}
export function RejectAssignment({
  projectId,
  taskId,
  version,
  title,
  className,
}: AcknowledgementProps & { className?: string }) {
  const { save, pending, feedback } = useProjectSave();
  return (
    <details className={className ?? "rounded-lg border border-border p-4"}>
      <summary className="cursor-pointer text-sm font-medium">
        Reject assignment
      </summary>
      <form
        method="post"
        className="mt-4 space-y-3"
        aria-label={`Reject assignment for ${title}`}
        onSubmit={async (e) => {
          e.preventDefault();
          await save(
            assignmentPath(projectId, taskId),
            {
              action: "reject",
              version,
              reason: new FormData(e.currentTarget).get("reason"),
            },
            "Assignment rejected.",
          );
        }}
      >
        {feedback}
        <fieldset disabled={pending} className="space-y-3">
          <Field
            label="Rejection reason"
            name="reason"
            multiline
            required
            maxLength={1000}
          />
          <Button variant="outline" type="submit">
            Confirm rejection
          </Button>
        </fieldset>
      </form>
    </details>
  );
}
export function AssignmentAcknowledgement(props: AcknowledgementProps) {
  return (
    <div className="space-y-3">
      <AcceptAssignmentButton {...props} />
      <RejectAssignment {...props} />
    </div>
  );
}
export function TaskAssignment({ data }: { data: TaskView }) {
  const { task: t, project: p } = data;
  const { save, pending, feedback } = useProjectSave();
  const path = `/api/projects/${p.id}/tasks/${t.id}/assignment`;
  const timestamp = (date: string | null) =>
    date
      ? new Intl.DateTimeFormat("en-IN", {
          timeZone: organizationTimeZone,
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(date)) + " IST"
      : "Not acknowledged";
  return (
    <section
      aria-label="Task assignment"
      className="rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <UserRound
            className="size-5 text-muted-foreground"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          Ownership
        </h2>
        <StatusBadge label={assignmentLabels[t.assignmentStatus]} />
      </div>
      {t.assignmentStatus === "accepted" &&
        !t.reviewerId &&
        t.status !== "completed" &&
        t.status !== "cancelled" && (
          <p className="mb-5 rounded-lg border border-border p-4 text-sm">
            This task needs a reviewer before work can continue.
          </p>
        )}
      <dl className="divide-y divide-border text-sm">
        {(
          [
            ["Assignee", t.assignee?.name, "Unassigned"],
            ["Reviewer", t.reviewer?.name, "Not assigned"],
            ["Assigned by", t.assignedBy?.name, "Not assigned"],
          ] as const
        ).map(([label, name, empty]) => (
          <div
            key={label}
            className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 py-2.5"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">
              {name ? (
                <Person name={name} />
              ) : (
                <span className="text-muted-foreground">{empty}</span>
              )}
            </dd>
          </div>
        ))}
        {(
          [
            [
              "Assigned on",
              t.assignedAt ? timestamp(t.assignedAt) : "Not assigned",
            ],
            ["Acknowledged", timestamp(t.acknowledgedAt)],
          ] as const
        ).map(([label, value]) => (
          <div
            key={label}
            className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-2.5"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {t.rejectionReason && (
        <p className="mt-4 whitespace-pre-wrap break-words text-sm">
          Rejection reason: {t.rejectionReason}
        </p>
      )}
      <div className="mt-5">
        {feedback}
        {data.canAcknowledge && (
          <AssignmentAcknowledgement
            projectId={p.id}
            taskId={t.id}
            version={p.version}
            title={t.title}
          />
        )}
      </div>
      {data.canManage && (
        <div className="mt-5 space-y-5 border-t border-border pt-5">
          <form
            method="post"
            key={`assign-${p.version}`}
            aria-label="Manage assignment"
            className="grid items-end gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              await save(
                path,
                {
                  action: "assign",
                  version: p.version,
                  assigneeId: values.get("assigneeId"),
                  reviewerId: values.get("reviewerId"),
                  ...(t.status !== "open"
                    ? { reason: values.get("reason") }
                    : {}),
                },
                "Task assigned.",
              );
            }}
          >
            <fieldset className="contents" disabled={pending}>
              <Choice
                label="Assign to"
                name="assigneeId"
                value={t.assigneeId ?? ""}
              >
                <option value="">Choose a project member</option>
                {data.candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Choice>
              {t.status !== "open" && (
                <div className="sm:col-span-2">
                  <Field
                    label="Reason for reassigning"
                    name="reason"
                    multiline
                    required
                    maxLength={1000}
                  />
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    The task goes back to Open and the new assignee must accept
                    it.
                  </p>
                </div>
              )}
              <Choice
                label="Reviewer"
                name="reviewerId"
                value={t.reviewerId ?? p.managerId}
              >
                {data.candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Choice>
              <div className="sm:col-span-2">
                <Button type="submit">
                  {t.assignmentStatus === "unassigned"
                    ? "Assign task"
                    : t.assignmentStatus === "rejected"
                      ? "Resolve rejection"
                      : "Reassign task"}
                </Button>
              </div>
            </fieldset>
          </form>
          {t.assignmentStatus !== "unassigned" && (
            <form
              method="post"
              key={`reviewer-${p.version}`}
              aria-label="Change reviewer"
              className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end"
              onSubmit={async (e) => {
                e.preventDefault();
                await save(
                  path,
                  {
                    action: "reviewer",
                    version: p.version,
                    reviewerId: new FormData(e.currentTarget).get("reviewerId"),
                  },
                  "Reviewer changed.",
                );
              }}
            >
              <fieldset disabled={pending} className="contents">
                <div className="min-w-0 flex-1">
                  <Choice
                    label="New reviewer"
                    name="reviewerId"
                    value={t.reviewerId ?? ""}
                  >
                    {data.candidates
                      .filter((u) => u.id !== t.assigneeId)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </Choice>
                </div>
                <Button variant="outline" type="submit">
                  Change reviewer
                </Button>
              </fieldset>
            </form>
          )}
          {t.assignmentStatus === "rejected" && (
            <Button
              disabled={pending}
              variant="outline"
              onClick={() =>
                save(
                  path,
                  { action: "return", version: p.version },
                  "Assignment returned to Unassigned.",
                )
              }
            >
              Return to Unassigned
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

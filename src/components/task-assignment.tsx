"use client";
import type { TaskView } from "@/lib/tasks";
import { assignmentLabels } from "@/lib/assignment-rules";
import { organizationTimeZone } from "@/lib/project-rules";
import { Choice, Field, useProjectSave } from "./project-fields";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
export function AssignmentAcknowledgement({
  projectId,
  taskId,
  version,
  title,
}: {
  projectId: string;
  taskId: string;
  version: number;
  title: string;
}) {
  const { save, pending, feedback } = useProjectSave();
  const path = `/api/projects/${projectId}/tasks/${taskId}/assignment`;
  return (
    <div className="space-y-3">
      {feedback}
      <Button
        disabled={pending}
        onClick={() =>
          save(path, { action: "accept", version }, "Assignment accepted.")
        }
      >
        Accept assignment
      </Button>
      <details className="rounded-lg border border-border p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Reject assignment
        </summary>
        <form
          className="mt-4 space-y-3"
          aria-label={`Reject assignment for ${title}`}
          onSubmit={async (e) => {
            e.preventDefault();
            await save(
              path,
              {
                action: "reject",
                version,
                reason: new FormData(e.currentTarget).get("reason"),
              },
              "Assignment rejected. The next action is with the project Manager.",
            );
          }}
        >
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
      className="rounded-xl border border-border bg-white p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Whose Court?</h2>
        <Badge>{assignmentLabels[t.assignmentStatus]}</Badge>
      </div>
      <p className="mb-5 break-words rounded-lg bg-accent p-4 text-sm">
        <strong>Action Required By:</strong> {t.actionOwner?.name ?? "Nobody"}
      </p>
      {t.assignmentStatus === "accepted" &&
        !t.reviewerId &&
        t.status !== "completed" &&
        t.status !== "cancelled" && (
          <p className="mb-5 rounded-lg border border-border p-4 text-sm">
            Manager action required: an eligible reviewer must be selected
            before this work can continue. Use Change reviewer; if none is
            available, add an eligible project member first.
          </p>
        )}
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {[
          ["Assignee / accountable owner", t.assignee?.name ?? "Unassigned"],
          ["Reviewer", t.reviewer?.name ?? "Not assigned"],
          ["Assigned by", t.assignedBy?.name ?? "Not assigned"],
          [
            "Assigned on",
            t.assignedAt ? timestamp(t.assignedAt) : "Not assigned",
          ],
          ["Acknowledged on", timestamp(t.acknowledgedAt)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {t.rejectionReason && (
        <p className="mt-4 whitespace-pre-wrap break-words text-sm">
          Rejection reason: {t.rejectionReason}
        </p>
      )}
      <p className="mt-4 text-xs leading-5 text-muted-foreground">
        Acknowledgement confirms the assignment. It does not start work.
      </p>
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
                "Assignment sent for acknowledgement.",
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
                    label="Active work reassignment reason"
                    name="reason"
                    multiline
                    required
                    maxLength={1000}
                  />
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    Reassignment returns this task to Open, withdraws any
                    pending review and requires fresh acknowledgement. Previous
                    work and submissions remain in history.
                  </p>
                </div>
              )}
              <Choice
                label="Assignment reviewer"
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

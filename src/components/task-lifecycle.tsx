"use client";
import { ListChecks } from "lucide-react";
import Link from "next/link";
import type { TaskView } from "@/lib/tasks";
import { organizationTimeZone } from "@/lib/project-rules";
import { deliverableUrl } from "@/lib/lifecycle-validation";
import { Field, useProjectSave } from "./project-fields";
import { Button } from "./ui/button";
const card =
  "rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)] sm:p-6";
function time(value: string) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: organizationTimeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value)) + " IST"
  );
}
export function TaskLifecycle({ data }: { data: TaskView }) {
  const { task: t, project: p } = data;
  const { save, pending, feedback } = useProjectSave();
  const path = `/api/projects/${p.id}/tasks/${t.id}/lifecycle`;
  const act = (input: object, message: string) =>
    save(path, { version: p.version, ...input }, message);
  return (
    <>
      <section aria-label="Task lifecycle" className={card}>
        <h2 className="mb-4 flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <ListChecks
            className="size-5 text-muted-foreground"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          Work and review
        </h2>
        {feedback}
        {t.completedAt && (
          <p className="mb-4 text-sm">
            Completed on{" "}
            <time dateTime={t.completedAt}>{time(t.completedAt)}</time>
          </p>
        )}
        {data.canExecute && t.status === "open" && (
          <Button
            disabled={pending}
            onClick={() => act({ action: "start" }, "Work started.")}
          >
            Start work
          </Button>
        )}
        {data.canExecute && t.status === "changes_requested" && (
          <Button
            disabled={pending}
            onClick={() =>
              act({ action: "resume" }, "Work resumed after changes.")
            }
          >
            Resume work
          </Button>
        )}
        {data.canExecute && t.status === "in_progress" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              method="post"
              key={`progress-${p.version}`}
              aria-label="Add progress update"
              onSubmit={async (e) => {
                e.preventDefault();
                await act(
                  {
                    action: "progress",
                    note: new FormData(e.currentTarget).get("note"),
                  },
                  "Progress update recorded.",
                );
              }}
            >
              <fieldset disabled={pending} className="space-y-3">
                <Field
                  label="Progress note"
                  name="note"
                  multiline
                  required
                  maxLength={3000}
                />
                <Button type="submit" variant="outline">
                  Add progress update
                </Button>
              </fieldset>
            </form>
            <form
              method="post"
              key={`submission-${p.version}`}
              aria-label="Submit work for review"
              className="border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                await act(
                  {
                    action: "submit",
                    note: v.get("note"),
                    deliverableUrl: v.get("deliverableUrl") || null,
                  },
                  "Work submitted for review.",
                );
              }}
            >
              <fieldset disabled={pending} className="space-y-3">
                <Field
                  label="Submission note"
                  name="note"
                  multiline
                  required
                  maxLength={5000}
                />
                <Field
                  label="Deliverable URL (optional)"
                  name="deliverableUrl"
                  type="url"
                  maxLength={2048}
                />
                <Button type="submit">Submit for review</Button>
              </fieldset>
            </form>
          </div>
        )}
        {t.status === "in_review" && !data.canReview && (
          <p className="text-sm text-muted-foreground">
            The next action is with {t.reviewer?.name ?? "the project Manager"}.
          </p>
        )}
        {data.canReview && data.currentSubmissionId && (
          <div className="space-y-6">
            <form
              method="post"
              key={`approve-${p.version}`}
              aria-label="Approve submission"
              onSubmit={async (e) => {
                e.preventDefault();
                await act(
                  {
                    action: "approve",
                    submissionId: data.currentSubmissionId,
                    note: new FormData(e.currentTarget).get("note"),
                  },
                  "Submission approved. Task completed.",
                );
              }}
            >
              <fieldset disabled={pending} className="space-y-3">
                <Field
                  label="Approval note (optional)"
                  name="note"
                  multiline
                  maxLength={5000}
                />
                <Button type="submit">Approve</Button>
              </fieldset>
            </form>
            <form
              method="post"
              key={`changes-${p.version}`}
              aria-label="Request submission changes"
              className="border-t border-border pt-5"
              onSubmit={async (e) => {
                e.preventDefault();
                await act(
                  {
                    action: "changes",
                    submissionId: data.currentSubmissionId,
                    note: new FormData(e.currentTarget).get("note"),
                  },
                  "Changes requested.",
                );
              }}
            >
              <fieldset disabled={pending} className="space-y-3">
                <Field
                  label="Required changes"
                  name="note"
                  multiline
                  required
                  maxLength={5000}
                />
                <Button type="submit" variant="outline">
                  Request changes
                </Button>
              </fieldset>
            </form>
          </div>
        )}
        {data.canReopen && (
          <form
            method="post"
            key={`reopen-${p.version}`}
            aria-label="Reopen completed task"
            className="mt-4"
            onSubmit={async (e) => {
              e.preventDefault();
              await act(
                {
                  action: "reopen",
                  reason: new FormData(e.currentTarget).get("reason"),
                },
                "Task reopened.",
              );
            }}
          >
            <fieldset disabled={pending} className="space-y-3">
              <Field
                label="Reopening reason"
                name="reason"
                required
                multiline
                maxLength={1000}
              />
              <Button type="submit" variant="outline">
                Reopen task
              </Button>
            </fieldset>
          </form>
        )}
        {!data.canExecute &&
          !data.canReview &&
          !data.canReopen &&
          t.status !== "in_review" &&
          !t.completedAt && (
            <p className="text-sm text-muted-foreground">
              Only the assignee can work on this task.
            </p>
          )}
      </section>
      <section
        id="submissions"
        aria-label="Submission history"
        className={card}
      >
        <h2 className="mb-4 text-lg font-semibold tracking-tight">
          Submission history
        </h2>
        {!data.submissions.length && (
          <p className="text-sm text-muted-foreground">
            No work has been submitted.
          </p>
        )}
        <ol className="space-y-5">
          {data.submissions.map((s) => (
            <li
              key={s.id}
              id={`submission-${s.id}`}
              className="space-y-3 border-l-2 border-border pl-4 text-sm"
            >
              <p className="font-medium">
                {s.author.name} ·{" "}
                <time dateTime={s.createdAt}>{time(s.createdAt)}</time>
              </p>
              <p className="whitespace-pre-wrap break-words">{s.note}</p>
              {s.deliverableUrl &&
                (deliverableUrl.safeParse(s.deliverableUrl).success ? (
                  <a
                    className="inline-block max-w-full break-all text-primary underline underline-offset-4"
                    href={s.deliverableUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                  >
                    Open deliverable: {s.deliverableUrl}
                  </a>
                ) : (
                  <p>Invalid deliverable link retained as text.</p>
                ))}
              <p className="text-xs text-muted-foreground">
                Reviewer at submission: {s.reviewer.name}
              </p>
              {s.decision && (
                <div className="rounded-lg bg-accent p-3">
                  <p className="font-medium">
                    {s.decision === "approved"
                      ? "Approved"
                      : "Changes requested"}{" "}
                    by {s.reviewedBy?.name} ·{" "}
                    {s.reviewedAt && time(s.reviewedAt)}
                  </p>
                  {s.reviewNote && (
                    <p className="mt-2 whitespace-pre-wrap break-words">
                      {s.reviewNote}
                    </p>
                  )}
                </div>
              )}
              {s.invalidatedAt && (
                <p className="whitespace-pre-wrap break-words text-muted-foreground">
                  Review withdrawn on {time(s.invalidatedAt)}:{" "}
                  {s.invalidationReason}
                </p>
              )}
              {!s.decision && !s.invalidatedAt && (
                <p className="text-muted-foreground">Awaiting review.</p>
              )}
            </li>
          ))}
        </ol>
        <nav
          aria-label="Submission history pagination"
          className="mt-5 flex justify-between gap-3"
        >
          {data.submissionPage > 1 ? (
            <Button asChild variant="outline">
              <Link
                href={`?historyPage=${data.historyPage}&submissionPage=${data.submissionPage - 1}`}
              >
                Previous
              </Link>
            </Button>
          ) : (
            <span />
          )}
          {data.hasMoreSubmissions && (
            <Button asChild variant="outline">
              <Link
                href={`?historyPage=${data.historyPage}&submissionPage=${data.submissionPage + 1}`}
              >
                Next
              </Link>
            </Button>
          )}
        </nav>
      </section>
    </>
  );
}

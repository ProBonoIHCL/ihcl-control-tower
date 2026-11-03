"use client";
import { useRef, useState } from "react";
import type { TaskActivity as ActivityData } from "@/lib/task-activity";
import { activityTimestamp } from "@/lib/activity-presentation";
import { Field } from "./project-fields";
import { Button } from "./ui/button";
const filters = [
  { value: "all", label: "All Activity" },
  { value: "comments", label: "Comments" },
  { value: "workflow", label: "Status & Assignment" },
  { value: "work", label: "Work Sessions" },
] as const;
export function TaskActivity({
  initial,
  projectId,
  taskId,
}: {
  initial: ActivityData;
  projectId: string;
  taskId: string;
}) {
  const [local, setLocal] = useState({ origin: initial, value: initial }),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  // Local pagination overrides its originating snapshot only. Existing workflow
  // refreshes can supply a newer snapshot without remounting this form or timer.
  const data = local.origin === initial ? local.value : initial;
  const busy = useRef(false),
    request = useRef<{ text: string; id: string } | null>(null);
  const path = `/api/projects/${projectId}/tasks/${taskId}`;
  async function json(response: Response) {
    if (response.status === 401) {
      window.location.replace("/login");
      throw new Error("Sign in to continue.");
    }
    const body = await response.json();
    if (!response.ok) {
      if (response.status === 403 || response.status === 404)
        setLocal({
          origin: initial,
          value: { ...data, entries: [], canComment: false },
        });
      throw new Error(body.error ?? "Unable to load activity.");
    }
    return body;
  }
  async function load(filter: string, page: string) {
    const next: ActivityData = await json(
      await fetch(`${path}/activity?${new URLSearchParams({ filter, page })}`, {
        cache: "no-store",
      }),
    );
    setLocal({ origin: initial, value: next });
  }
  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? "Unable to update activity. Check your connection and retry; an unchanged comment is safe to resend."
          : cause instanceof Error
            ? cause.message
            : "Unable to update activity. Check your connection and try again.",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <section
      id="activity"
      aria-label="Task activity"
      aria-busy={pending}
      className="space-y-5 rounded-xl border border-border bg-white p-5 sm:p-6"
    >
      <div>
        <h2 className="text-lg font-semibold">Activity</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Oldest first, in organization time. Comments communicate without
          changing workflow or timers.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-border p-3 text-sm">
          {error}
        </p>
      )}
      {data.canComment && (
        <form
          aria-label="Post task comment"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              text = String(new FormData(form).get("text") ?? "").trim();
            if (!request.current || request.current.text !== text)
              request.current = { text, id: crypto.randomUUID() };
            const payload = { text, requestId: request.current.id };
            await run(async () => {
              await json(
                await fetch(`${path}/comments`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify(payload),
                }),
              );
              // Only refresh this feed. A lost response retains the same request key for a safe retry.
              await load("all", "last");
              request.current = null;
              form.reset();
            });
          }}
        >
          <fieldset disabled={pending} className="space-y-3">
            <Field
              label="Comment"
              name="text"
              required
              multiline
              maxLength={3000}
            />
            <Button type="submit">Post Comment</Button>
          </fieldset>
        </form>
      )}
      {!data.canComment && (
        <p className="text-sm text-muted-foreground">
          You can read this activity. Posting requires an eligible project
          participant and open work.
        </p>
      )}
      <div
        role="group"
        aria-label="Activity filters"
        className="flex flex-wrap gap-2"
      >
        {filters.map((f) => (
          <Button
            key={f.value}
            type="button"
            variant={data.filter === f.value ? "default" : "outline"}
            aria-pressed={data.filter === f.value}
            disabled={pending}
            onClick={() => run(() => load(f.value, "1"))}
          >
            {f.label}
          </Button>
        ))}
      </div>
      {pending && (
        <p role="status" className="text-sm text-muted-foreground">
          Updating activity…
        </p>
      )}
      {!pending && !data.entries.length && (
        <p className="text-sm text-muted-foreground">
          No activity in this view.
        </p>
      )}
      <ol aria-label="Activity entries" className="space-y-5">
        {data.entries.map((entry) => (
          <li
            key={entry.id}
            id={`activity-${entry.id}`}
            className="space-y-2 border-l-2 border-border pl-4"
          >
            <p className="text-sm font-medium">{entry.description}</p>
            <p className="text-xs text-muted-foreground">
              {entry.actor.name || "Former participant"} ·{" "}
              <time dateTime={entry.createdAt}>
                {activityTimestamp(entry.createdAt)}
              </time>
            </p>
            {entry.comment && (
              <p className="whitespace-pre-wrap break-words text-sm">
                {entry.comment.text}
              </p>
            )}
            {entry.details.map((detail, index) => (
              <p
                key={index}
                className="whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground"
              >
                {detail}
              </p>
            ))}
            {entry.reference && (
              <a
                className="inline-block text-xs text-primary underline underline-offset-4"
                href={entry.reference.href}
              >
                {entry.reference.label}
              </a>
            )}
            {entry.deliverableUrl && (
              <a
                className="block max-w-full break-all text-xs text-primary underline"
                href={entry.deliverableUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                Open deliverable
              </a>
            )}
          </li>
        ))}
      </ol>
      <nav
        aria-label="Activity pagination"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <Button
          type="button"
          variant="outline"
          disabled={pending || data.page <= 1}
          onClick={() => run(() => load(data.filter, String(data.page - 1)))}
        >
          Previous activity
        </Button>
        <span className="text-xs text-muted-foreground">
          Page {data.page} of {data.pages}
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={pending || !data.hasNext}
          onClick={() => run(() => load(data.filter, String(data.page + 1)))}
        >
          Next activity
        </Button>
      </nav>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => load(data.filter, "last"))}
        >
          Latest activity
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => load(data.filter, String(data.page)))}
        >
          Refresh activity
        </Button>
      </div>
    </section>
  );
}

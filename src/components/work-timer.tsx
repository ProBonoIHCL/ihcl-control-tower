"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  PersonalWorkTime,
  TaskWorkTime,
  WorkSessionView,
} from "@/lib/work-session-data";
import { formatWorkTime, parseWorkTime } from "@/lib/work-time-rules";
import { organizationTimeZone } from "@/lib/project-rules";
import { Field } from "./project-fields";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
const card = "rounded-xl border border-border bg-white p-5 sm:p-6";
function timestamp(value: string) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: organizationTimeZone,
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(value)) + " IST"
  );
}
function useSnapshot<T>(url: string, initial: T) {
  const [data, setData] = useState(initial),
    [error, setError] = useState("");
  const inFlight = useRef<Promise<void> | null>(null);
  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const request = (async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (response.status === 401) {
          window.location.replace("/login");
          return;
        }
        if (!response.ok) throw new Error("Unavailable");
        setData(await response.json());
        setError("");
      } catch {
        setError(
          "Cannot refresh timer state. Reconnect to verify the latest server record.",
        );
      }
    })();
    inFlight.current = request;
    void request.finally(() => {
      if (inFlight.current === request) inFlight.current = null;
    });
    return request;
  }, [url]);
  useEffect(() => {
    const reload = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(reload, 30000);
    window.addEventListener("online", reload);
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", reload);
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [refresh]);
  return { data, refresh, error };
}
function useTimeWrite(refresh: () => Promise<void>) {
  const router = useRouter(),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false),
    [activePath, setActivePath] = useState("");
  async function send(path: string, body: unknown, success: string) {
    setPending(true);
    setMessage("");
    setActivePath("");
    setFailed(false);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        window.location.replace("/login");
        return false;
      }
      const result = await response.json();
      if (!response.ok) {
        setFailed(true);
        setMessage(result.error ?? "Unable to update the timer.");
        if (
          typeof result.activeTaskPath === "string" &&
          result.activeTaskPath.startsWith("/projects/")
        )
          setActivePath(result.activeTaskPath);
        await refresh();
        return false;
      }
      setMessage(success);
      await refresh();
      // Refresh server-rendered task history and My Work action cards only
      // after a successful user mutation, never from polling or display ticks.
      router.refresh();
      return true;
    } catch {
      setFailed(true);
      setMessage(
        "Unable to save. Reconnect and refresh before retrying; the server timer may still be running.",
      );
      return false;
    } finally {
      setPending(false);
    }
  }
  return {
    send,
    pending,
    feedback: message ? (
      <div
        role={failed ? "alert" : "status"}
        className="mb-4 rounded-lg border border-border p-3 text-sm"
      >
        {message}
        {activePath && (
          <Link
            className="mt-2 block underline underline-offset-4"
            href={activePath}
          >
            Open existing timer
          </Link>
        )}
      </div>
    ) : null,
  };
}
function LiveDuration({
  milliseconds,
  running,
}: {
  milliseconds: number;
  running: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!running) return;
    const anchor = performance.now();
    const timer = setInterval(
      () => setElapsed(Math.max(0, performance.now() - anchor)),
      1000,
    );
    return () => clearInterval(timer);
  }, [running]);
  return (
    <span
      role="timer"
      aria-live="off"
      aria-label="Elapsed active time"
      className="font-mono text-3xl font-semibold tabular-nums tracking-tight"
    >
      {formatWorkTime(milliseconds + elapsed)}
    </span>
  );
}
function ActiveTimer({
  session,
  serverNow,
  pending,
  onAction,
}: {
  session: WorkSessionView | null;
  serverNow: string;
  pending: boolean;
  onAction: (
    session: WorkSessionView,
    action: "pause" | "resume" | "stop",
  ) => void;
}) {
  if (!session)
    return (
      <p className="text-sm text-muted-foreground">
        No Running or Paused timer.
      </p>
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="break-words font-medium">{session.taskTitle}</p>
        <Badge>{session.state === "running" ? "Running" : "Paused"}</Badge>
      </div>
      <LiveDuration
        key={`${serverNow}-${session.id}-${session.version}`}
        milliseconds={session.originalMilliseconds}
        running={session.state === "running"}
      />
      {session.taskPath && (
        <Link
          className="block text-sm text-primary underline underline-offset-4"
          href={session.taskPath}
        >
          Open active task
        </Link>
      )}
      {session.canMutate && (
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={pending}
            variant="outline"
            onClick={() =>
              onAction(
                session,
                session.state === "running" ? "pause" : "resume",
              )
            }
          >
            {session.state === "running" ? "Pause timer" : "Resume timer"}
          </Button>
          <Button disabled={pending} onClick={() => onAction(session, "stop")}>
            Stop timer
          </Button>
        </div>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        {session.state === "running"
          ? "Running time continues on the server when you close this page."
          : "Paused time does not accumulate. Stop this session before starting another task timer."}
      </p>
    </div>
  );
}
export function QuickStartTimer({
  projectId,
  taskId,
  projectVersion,
}: {
  projectId: string;
  taskId: string;
  projectVersion: number;
}) {
  const { send, pending, feedback } = useTimeWrite(async () => {});
  return (
    <div>
      {feedback}
      <Button
        disabled={pending}
        variant="outline"
        onClick={() =>
          send(
            `/api/projects/${projectId}/tasks/${taskId}/work-sessions`,
            { action: "start", projectVersion, requestId: crypto.randomUUID() },
            "Work timer started.",
          )
        }
      >
        Start timer
      </Button>
    </div>
  );
}
function SessionRecords({
  sessions,
  pending,
  correct,
}: {
  sessions: WorkSessionView[];
  pending: boolean;
  correct: (
    session: WorkSessionView,
    seconds: number,
    reason: string,
  ) => Promise<boolean>;
}) {
  const [invalid, setInvalid] = useState("");
  return (
    <div className="space-y-4">
      {invalid && (
        <p role="alert" className="text-sm">
          {invalid}
        </p>
      )}
      {!sessions.length && (
        <p className="text-sm text-muted-foreground">
          No work sessions in this view.
        </p>
      )}
      {sessions.map((s) => (
        <article
          key={`${s.id}-${s.version}`}
          aria-label={`Work session for ${s.taskTitle}`}
          className="space-y-3 rounded-lg border border-border p-4 text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="break-words font-medium">
              {s.employee.name} · {s.taskTitle}
            </p>
            <Badge>
              {s.state === "stopped"
                ? "Stopped"
                : s.state === "running"
                  ? "Running"
                  : "Paused"}
            </Badge>
          </div>
          <p>
            Started <time dateTime={s.startedAt}>{timestamp(s.startedAt)}</time>
          </p>
          <p>
            {s.stoppedAt ? (
              <>
                Ended{" "}
                <time dateTime={s.stoppedAt}>{timestamp(s.stoppedAt)}</time>
              </>
            ) : (
              "Session remains open"
            )}
          </p>
          <p className="font-medium">
            Recorded active time:{" "}
            <span className="font-mono tabular-nums">
              {formatWorkTime(s.effectiveMilliseconds)}
            </span>
            {s.corrections.length > 0 && " · Corrected"}
          </p>
          {s.stopReason && (
            <p className="break-words text-xs text-muted-foreground">
              Stop reason: {s.stopReason}
            </p>
          )}
          {s.corrections.length > 0 && (
            <details>
              <summary className="cursor-pointer font-medium">
                Correction history
              </summary>
              <p className="mt-3">
                Original active duration:{" "}
                {formatWorkTime(s.originalMilliseconds)}
              </p>
              <ol className="mt-3 space-y-3">
                {s.corrections.map((c) => (
                  <li key={c.id} className="border-l-2 border-border pl-3">
                    <p>
                      {formatWorkTime(c.previousMilliseconds)} →{" "}
                      {formatWorkTime(c.correctedMilliseconds)}
                    </p>
                    <p>
                      {c.actor.name} · {timestamp(c.createdAt)}
                    </p>
                    <p className="whitespace-pre-wrap break-words">
                      {c.reason}
                    </p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          {s.canCorrect && (
            <details>
              <summary className="cursor-pointer font-medium">
                Correct stopped time
              </summary>
              <form
                aria-label={`Correct work session ${s.id}`}
                className="mt-4 space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const values = new FormData(e.currentTarget),
                    seconds = parseWorkTime(String(values.get("duration")));
                  if (seconds === null) {
                    setInvalid(
                      "Use HH:MM:SS with minutes and seconds between 00 and 59.",
                    );
                    return;
                  }
                  setInvalid("");
                  await correct(s, seconds, String(values.get("reason")));
                }}
              >
                <fieldset disabled={pending} className="space-y-3">
                  <Field
                    label="Corrected duration (HH:MM:SS)"
                    name="duration"
                    value={formatWorkTime(s.effectiveMilliseconds)}
                    required
                    maxLength={12}
                  />
                  <Field
                    label="Time correction reason"
                    name="reason"
                    multiline
                    required
                    maxLength={1000}
                  />
                  <p className="text-xs leading-5 text-muted-foreground">
                    Corrections trim the latest active time. The original record
                    remains unchanged. You may restore a reduction up to the
                    original duration.
                  </p>
                  <Button type="submit" variant="outline">
                    Save time correction
                  </Button>
                </fieldset>
              </form>
            </details>
          )}
        </article>
      ))}
    </div>
  );
}
export function TaskWorkTimer({ initial }: { initial: TaskWorkTime }) {
  const path = `/api/projects/${initial.task.projectId}/tasks/${initial.task.id}/work-sessions`,
    snapshot = useSnapshot(path + `?page=${initial.page}`, initial),
    { data } = snapshot;
  const { send, pending, feedback } = useTimeWrite(snapshot.refresh);
  const action = (s: WorkSessionView, a: "pause" | "resume" | "stop") => {
    void send(
      `/api/projects/${s.projectId}/tasks/${s.taskId}/work-sessions`,
      { action: a, sessionId: s.id, version: s.version },
      `Timer ${a === "pause" ? "paused" : a === "resume" ? "resumed" : "stopped"}.`,
    );
  };
  return (
    <section id="work-timer" aria-label="Task work timer" className={card}>
      <h2 className="mb-4 text-lg font-semibold">Work timer</h2>
      {feedback}
      {snapshot.error && (
        <p role="alert" className="mb-4 text-sm">
          {snapshot.error}
        </p>
      )}
      <ActiveTimer
        session={data.active}
        serverNow={data.serverNow}
        pending={pending}
        onAction={action}
      />
      {!data.active && data.canStart && (
        <Button
          className="mt-4"
          disabled={pending}
          onClick={() =>
            send(
              path,
              {
                action: "start",
                requestId: crypto.randomUUID(),
                projectVersion: data.task.version,
              },
              "Work timer started.",
            )
          }
        >
          Start timer
        </Button>
      )}
      {!data.active && !data.canStart && (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          Timers require your accepted assignment, an In Progress task, an
          eligible reviewer and a project that is not On Hold. Use Start Work
          first when Ready to Start.
        </p>
      )}
      {data.active && data.active.taskId !== data.task.id && (
        <p className="mt-3 text-sm">
          Your active session belongs to another task. Stop it before starting
          this task timer.
        </p>
      )}
      <p className="my-5 text-sm font-medium">
        {data.allRecords
          ? "Total recorded time for this task"
          : "My recorded time on this task"}
        :{" "}
        <span className="font-mono">
          {formatWorkTime(data.totalMilliseconds)}
        </span>
      </p>
      <h3 className="mb-4 border-t border-border pt-5 font-semibold">
        Work Sessions
      </h3>
      <SessionRecords
        sessions={data.sessions}
        pending={pending}
        correct={(s, correctedSeconds, reason) =>
          send(
            path,
            {
              action: "correct",
              sessionId: s.id,
              version: s.version,
              correctedSeconds,
              reason,
            },
            "Time correction recorded. Original evidence is preserved.",
          )
        }
      />
      <nav
        aria-label="Work sessions pagination"
        className="mt-5 flex justify-between gap-3"
      >
        {data.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={`?timePage=${data.page - 1}#work-timer`}>
              Previous work sessions
            </Link>
          </Button>
        ) : (
          <span />
        )}
        {data.hasNext && (
          <Button asChild variant="outline">
            <Link href={`?timePage=${data.page + 1}#work-timer`}>
              Next work sessions
            </Link>
          </Button>
        )}
      </nav>
    </section>
  );
}
export function MyWorkTimer({ initial }: { initial: PersonalWorkTime }) {
  const snapshot = useSnapshot(
      `/api/work-sessions?page=${initial.page}`,
      initial,
    ),
    { data } = snapshot;
  const { send, pending, feedback } = useTimeWrite(snapshot.refresh);
  return (
    <section id="work-timer" aria-label="My work timer" className={card}>
      <h2 className="mb-4 text-xl font-semibold">My work timer</h2>
      {feedback}
      {snapshot.error && (
        <p role="alert" className="mb-4 text-sm">
          {snapshot.error}
        </p>
      )}
      <ActiveTimer
        session={data.active}
        serverNow={data.serverNow}
        pending={pending}
        onAction={(s, action) => {
          void send(
            `/api/projects/${s.projectId}/tasks/${s.taskId}/work-sessions`,
            { action, sessionId: s.id, version: s.version },
            "Work timer updated.",
          );
        }}
      />
      {!data.active && (
        <p className="mt-3 text-sm text-muted-foreground">
          Use Start timer on an In Progress task in Needs My Action, or open its
          task page.
        </p>
      )}
      <p className="mt-5 font-medium">
        Today&apos;s recorded work time:{" "}
        <span className="font-mono">
          {formatWorkTime(data.todayMilliseconds)}
        </span>
      </p>
      <p className="mb-5 mt-2 text-xs leading-5 text-muted-foreground">
        {data.date} · Asia/Kolkata · Server snapshot {timestamp(data.serverNow)}
        . Totals use active intervals overlapping today, including sessions
        started on earlier days.
      </p>
      <details>
        <summary className="cursor-pointer font-semibold">
          My session history
        </summary>
        <div className="mt-4">
          <SessionRecords
            sessions={data.sessions}
            pending={pending}
            correct={(s, correctedSeconds, reason) =>
              send(
                `/api/projects/${s.projectId}/tasks/${s.taskId}/work-sessions`,
                {
                  action: "correct",
                  sessionId: s.id,
                  version: s.version,
                  correctedSeconds,
                  reason,
                },
                "Time correction recorded.",
              )
            }
          />
        </div>
      </details>
      <nav
        aria-label="My session history pagination"
        className="mt-5 flex justify-between gap-3"
      >
        {data.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={`?timePage=${data.page - 1}#work-timer`}>
              Previous personal sessions
            </Link>
          </Button>
        ) : (
          <span />
        )}
        {data.hasNext && (
          <Button asChild variant="outline">
            <Link href={`?timePage=${data.page + 1}#work-timer`}>
              Next personal sessions
            </Link>
          </Button>
        )}
      </nav>
    </section>
  );
}

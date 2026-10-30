import type { Prisma } from "../generated/prisma/client";
import {
  isProjectManager,
  localCalendarDate,
  organizationTimeZone,
} from "./project-rules";
import { primaryRole, type RolePrincipal } from "./roles";
export const workTimeActions = {
  work_session_started: "Work session started",
  work_session_paused: "Work session paused",
  work_session_resumed: "Work session resumed",
  work_session_stopped: "Work session stopped",
  work_session_auto_stopped: "Work session automatically stopped",
  time_corrected: "Time correction performed",
} as const;
export function mayViewAllTime(
  user: RolePrincipal & { id: string },
  project: { managerId: string },
) {
  return (
    isProjectManager(user, project) || primaryRole(user) === "department_head"
  );
}
export function timeHistoryScope(
  user: RolePrincipal & { id: string },
  project: { managerId: string },
): Prisma.AdminActivityWhereInput {
  return mayViewAllTime(user, project)
    ? {}
    : { OR: [{ workSessionId: null }, { subjectUserId: user.id }] };
}
export function millisecondsBetween(start: Date, end: Date): bigint {
  const value = end.getTime() - start.getTime();
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(
      "Work duration must be a nonnegative, precise interval.",
    );
  return BigInt(value);
}
export function formatWorkTime(milliseconds: number) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
export function parseWorkTime(value: string) {
  if (!/^\d{2,6}:[0-5]\d:[0-5]\d$/.test(value)) return null;
  const [h, m, s] = value.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}
// Organization midnight is determined from the configured timezone, not the browser.
export function workDayBounds(now: Date, timeZone = organizationTimeZone) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = (d: Date) =>
    Object.fromEntries(
      fmt
        .formatToParts(d)
        .filter((p) => p.type !== "literal")
        .map((p) => [p.type, Number(p.value)]),
    );
  const p = parts(now),
    startUtc = Date.UTC(p.year, p.month - 1, p.day);
  const midnight = (target: number) => {
    let guess = target;
    for (let i = 0; i < 3; i++) {
      const q = parts(new Date(guess));
      guess -=
        Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second) -
        target;
    }
    return new Date(guess);
  };
  return {
    start: midnight(startUtc),
    end: midnight(startUtc + 86400000),
    date:
      timeZone === organizationTimeZone
        ? localCalendarDate(now)
        : new Intl.DateTimeFormat("en-CA", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(now),
  };
}
// Corrections retain the first N active milliseconds, trimming from the end.
export function overlappingWork(
  intervals: { startedAt: Date; endedAt: Date | null }[],
  effectiveMilliseconds: bigint,
  from: Date,
  to: Date,
  now: Date,
) {
  let budget = effectiveMilliseconds,
    total = 0n,
    previousEnd: Date | null = null;
  for (const interval of intervals) {
    const end = interval.endedAt ?? now;
    if (previousEnd && interval.startedAt < previousEnd)
      throw new RangeError("Overlapping active intervals are invalid.");
    const duration = millisecondsBetween(interval.startedAt, end),
      retained = duration < budget ? duration : budget;
    const retainedEnd = interval.startedAt.getTime() + Number(retained);
    total += BigInt(
      Math.max(
        0,
        Math.min(retainedEnd, to.getTime()) -
          Math.max(interval.startedAt.getTime(), from.getTime()),
      ),
    );
    budget -= retained;
    previousEnd = end;
  }
  return total;
}

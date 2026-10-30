import { describe, it, expect } from "vitest";
import {
  millisecondsBetween,
  formatWorkTime,
  parseWorkTime,
  workDayBounds,
  overlappingWork,
  timeHistoryScope,
} from "../../src/lib/work-time-rules";
import { workTimeSchema } from "../../src/lib/work-time-validation";
describe("precise work durations and validation", () => {
  it("retains fractional seconds across intervals and formats durations over 24 hours", () => {
    expect(
      millisecondsBetween(new Date(1000), new Date(1555)) +
        millisecondsBetween(new Date(2000), new Date(2555)),
    ).toBe(1110n);
    expect(formatWorkTime(1110)).toBe("00:00:01");
    expect(formatWorkTime(90061000)).toBe("25:01:01");
    expect(parseWorkTime("25:01:01")).toBe(90061);
    for (const s of ["1:00:00", "00:60:00", "00:00:60", "-1:00:00", "hello"])
      expect(parseWorkTime(s)).toBeNull();
    expect(() => millisecondsBetween(new Date(1000), new Date(999))).toThrow();
  });
  it("uses organization midnight, independent of the browser timezone, and supports DST day bounds", () => {
    const { start, end } = workDayBounds(new Date("2026-10-30T00:00:00Z"));
    expect(start.toISOString()).toBe("2026-10-29T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-10-30T18:30:00.000Z");
    const spring = workDayBounds(
      new Date("2026-03-08T12:00:00Z"),
      "America/New_York",
    );
    expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * 3600000);
    const autumn = workDayBounds(
      new Date("2026-11-01T12:00:00Z"),
      "America/New_York",
    );
    expect(autumn.end.getTime() - autumn.start.getTime()).toBe(25 * 3600000);
  });
  it("counts only active overlap and trims corrected time from the latest intervals", () => {
    const intervals = [
      {
        startedAt: new Date("2026-10-29T18:29:50Z"),
        endedAt: new Date("2026-10-29T18:30:10Z"),
      },
      {
        startedAt: new Date("2026-10-29T18:30:30Z"),
        endedAt: new Date("2026-10-29T18:30:40Z"),
      },
    ];
    const bounds = workDayBounds(new Date("2026-10-30T00:00:00Z"));
    expect(
      overlappingWork(intervals, 30000n, bounds.start, bounds.end, bounds.end),
    ).toBe(20000n);
    expect(
      overlappingWork(intervals, 15000n, bounds.start, bounds.end, bounds.end),
    ).toBe(5000n);
    expect(
      overlappingWork(intervals, 5000n, bounds.start, bounds.end, bounds.end),
    ).toBe(0n);
    expect(() =>
      overlappingWork(
        [
          { startedAt: new Date(1000), endedAt: new Date(3000) },
          { startedAt: new Date(2000), endedAt: new Date(4000) },
        ],
        4000n,
        new Date(0),
        new Date(5000),
        new Date(5000),
      ),
    ).toThrow();
  });
  it("rejects client timestamps, forged owners, invalid corrections and missing revisions", () => {
    for (const data of [
      { action: "start", requestId: "bad", projectVersion: 1 },
      {
        action: "start",
        requestId: "cd1d6708-1590-4a51-b875-166f30452a51",
        projectVersion: 1,
        startedAt: "2026-01-01",
      },
      { action: "stop", sessionId: "s" },
      { action: "pause", sessionId: "s", version: 1, employeeId: "other" },
      {
        action: "correct",
        sessionId: "s",
        version: 1,
        correctedSeconds: -1,
        reason: "Fix",
      },
      {
        action: "correct",
        sessionId: "s",
        version: 1,
        correctedSeconds: 1.2,
        reason: "Fix",
      },
      {
        action: "correct",
        sessionId: "s",
        version: 1,
        correctedSeconds: 1,
        reason: " ",
      },
    ])
      expect(workTimeSchema.safeParse(data).success).toBe(false);
  });
  it("limits other employees' time events to the designated Manager or Department Head", () => {
    expect(
      timeHistoryScope(
        { id: "m", role: "user", operationalRole: "manager" },
        { managerId: "m" },
      ),
    ).toEqual({});
    expect(
      timeHistoryScope(
        { id: "h", role: "user", operationalRole: "department_head" },
        { managerId: "m" },
      ),
    ).toEqual({});
    expect(
      timeHistoryScope(
        { id: "a", role: "admin", operationalRole: "employee" },
        { managerId: "m" },
      ),
    ).toEqual({ OR: [{ workSessionId: null }, { subjectUserId: "a" }] });
  });
});

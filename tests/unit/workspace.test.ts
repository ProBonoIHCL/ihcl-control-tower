import { describe, it, expect } from "vitest";
import { dueWindow, compareAttention } from "../../src/lib/workspace-rules";
import { localCalendarDate } from "../../src/lib/project-rules";
import { planSchema } from "../../src/lib/task-plans";
describe("personal workspace", () => {
  it("uses organization calendar days including today and the seventh day", () => {
    const today = localCalendarDate(new Date("2026-11-03T18:30:00Z"));
    expect(today).toBe("2026-11-04");
    expect(dueWindow(new Date("2026-11-03"), today)).toBe("overdue");
    expect(dueWindow(new Date("2026-11-04"), today)).toBe("today");
    expect(dueWindow(new Date("2026-11-11"), today)).toBe("soon");
    expect(dueWindow(new Date("2026-11-12"), today)).toBeNull();
    expect(dueWindow(null, today)).toBeNull();
  });
  it("orders attention by overdue, blockers, reviews, acknowledgements and changes, then priority and date", () => {
    const row = (
      id: string,
      reason: string,
      priority = "medium",
      dueDate: Date | null = null,
    ) => ({ id, reason, priority, dueDate });
    const rows = [
      row("changes", "Changes requested"),
      row("ack", "Acknowledge assignment"),
      row("review", "Review decision required"),
      row("block", "Blocker to resolve"),
      row("late", "Continue work", "low", new Date("2026-11-02")),
    ];
    expect(
      rows
        .sort((a, b) => compareAttention(a, b, "2026-11-03"))
        .map((r) => r.id),
    ).toEqual(["late", "block", "review", "ack", "changes"]);
    expect(
      compareAttention(
        row("a", "Continue work", "critical"),
        row("b", "Continue work", "low"),
        "2026-11-03",
      ),
    ).toBeLessThan(0);
    expect(
      compareAttention(
        row("a", "Continue work"),
        row("b", "Continue work"),
        "2026-11-03",
      ),
    ).toBeLessThan(0);
  });
  it("validates real planned dates and rejects spoofed private identities and workflow fields", () => {
    const body = {
      taskId: "task",
      projectId: "project",
      plannedDate: "2026-11-03",
      version: 0,
      projectVersion: 1,
    };
    expect(planSchema.safeParse(body).success).toBe(true);
    expect(planSchema.safeParse({ ...body, plannedDate: null }).success).toBe(
      true,
    );
    for (const change of [
      { plannedDate: "2026-02-30" },
      { version: -1 },
      { employeeId: "other" },
      { status: "completed" },
      { dueDate: "2026-11-03" },
    ])
      expect(planSchema.safeParse({ ...body, ...change }).success).toBe(false);
  });
});

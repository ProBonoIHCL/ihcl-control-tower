import { describe, it, expect } from "vitest";
import {
  createTaskSchema,
  updateTaskSchema,
} from "../../src/lib/task-validation";
import { isTaskOverdue } from "../../src/lib/task-rules";
describe("task input and date rules", () => {
  it("accepts optional effort and dates without introducing execution states", () => {
    const result = createTaskSchema.parse({
      version: 1,
      title: "  Delivery brief  ",
    });
    expect(result.title).toBe("Delivery brief");
    expect(result.priority).toBe("medium");
    expect(result.estimatedHours).toBeNull();
    for (const estimatedHours of [0, -1, 10001, 0.001, Infinity, NaN, "2"])
      expect(
        createTaskSchema.safeParse({
          version: 1,
          title: "Task",
          estimatedHours,
        }).success,
      ).toBe(false);
    expect(
      createTaskSchema.safeParse({
        version: 1,
        title: "Task",
        estimatedHours: 2.75,
        dueDate: "2028-02-29",
      }).success,
    ).toBe(true);
  });
  it("rejects empty/long titles, invalid dates, priorities and protected field changes", () => {
    for (const extra of [
      { title: " " },
      { title: "x".repeat(161) },
      { description: "x".repeat(5001) },
      { priority: "urgent" },
      { dueDate: "2026-02-30" },
      { status: "completed" },
      { creatorId: "forged" },
      { projectId: "other" },
    ])
      expect(
        createTaskSchema.safeParse({ version: 1, title: "Task", ...extra })
          .success,
      ).toBe(false);
    expect(
      updateTaskSchema.safeParse({
        action: "edit",
        version: 1,
        title: "Task",
        parentTaskId: "self",
      }).success,
    ).toBe(false);
    expect(
      updateTaskSchema.safeParse({ action: "cancel", version: 1, reason: " " })
        .success,
    ).toBe(false);
  });
  it("uses the same IST calendar boundary and excludes cancelled/undated tasks from overdue", () => {
    const before = new Date("2026-10-29T18:29:59Z"),
      after = new Date("2026-10-29T18:30:00Z");
    expect(isTaskOverdue("2026-10-29", "open", before)).toBe(false);
    expect(isTaskOverdue("2026-10-29", "open", after)).toBe(true);
    expect(isTaskOverdue("2026-10-29", "cancelled", after)).toBe(false);
    expect(isTaskOverdue(null, "open", after)).toBe(false);
  });
});

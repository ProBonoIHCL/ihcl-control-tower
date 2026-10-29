import { describe, it, expect } from "vitest";
import {
  lifecycleSchema,
  deliverableUrl,
} from "../../src/lib/lifecycle-validation";
import { actionOwnerId } from "../../src/lib/assignment-rules";
import { taskDisplayStatus, isTaskOverdue } from "../../src/lib/task-rules";
describe("lifecycle validation and ownership", () => {
  it("derives employee, reviewer, management-resolution and terminal ownership", () => {
    const task = {
      status: "open",
      assignmentStatus: "accepted",
      assigneeId: "employee",
      reviewerId: "reviewer",
    };
    for (const status of ["open", "in_progress", "changes_requested"])
      expect(actionOwnerId({ ...task, status }, "manager")).toBe("employee");
    expect(actionOwnerId({ ...task, status: "in_review" }, "manager")).toBe(
      "reviewer",
    );
    for (const status of [
      "open",
      "in_progress",
      "in_review",
      "changes_requested",
    ])
      expect(
        actionOwnerId({ ...task, status, reviewerId: null }, "manager"),
      ).toBe("manager");
    for (const status of ["completed", "cancelled"])
      expect(actionOwnerId({ ...task, status }, "manager")).toBeNull();
    expect(taskDisplayStatus(task)).toBe("Ready to Start");
  });
  it("allows only ordinary external HTTP(S) links, without fetching them", () => {
    for (const value of [
      "https://example.invalid/deliverable",
      "http://intranet.invalid/work",
    ])
      expect(deliverableUrl.safeParse(value).success).toBe(true);
    for (const value of [
      "javascript:alert(1)",
      "file:///C:/secret",
      "data:text/html,hi",
      "/relative",
      "https://user:password@example.invalid/",
      "https://x.invalid/" + "a".repeat(2048),
    ])
      expect(deliverableUrl.safeParse(value).success).toBe(false);
  });
  it("requires meaningful notes, review identity, revision and reopening reason", () => {
    for (const input of [
      { action: "start" },
      { action: "progress", version: 1, note: " " },
      { action: "progress", version: 1, note: "x".repeat(3001) },
      { action: "submit", version: 1, note: " " },
      { action: "changes", version: 1, submissionId: "s", note: "" },
      { action: "approve", version: 1 },
      { action: "reopen", version: 1, reason: " " },
      { action: "start", version: 1, status: "completed" },
    ])
      expect(lifecycleSchema.safeParse(input).success).toBe(false);
    expect(
      lifecycleSchema.safeParse({
        action: "approve",
        version: 1,
        submissionId: "s",
      }).success,
    ).toBe(true);
  });
  it("keeps all unfinished statuses overdue and excludes successful/withdrawn work", () => {
    const now = new Date("2026-10-30T12:00:00Z");
    for (const status of [
      "open",
      "in_progress",
      "in_review",
      "changes_requested",
    ])
      expect(isTaskOverdue("2026-10-29", status, now)).toBe(true);
    for (const status of ["completed", "cancelled"])
      expect(isTaskOverdue("2026-10-29", status, now)).toBe(false);
  });
});

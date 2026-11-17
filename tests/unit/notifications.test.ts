import { describe, expect, it } from "vitest";
import {
  reminderKey,
  reminderKind,
  reminderText,
} from "../../src/lib/deadline-reminders";
import { taskEventDrafts } from "../../src/lib/notifications";
import { localCalendarDate } from "../../src/lib/project-rules";

const project = { id: "p1", name: "Fire Safety Week", managerId: "mgr" };
const task = {
  id: "t1",
  title: "Prepare report",
  assigneeId: "emp",
  reviewerId: "rev",
};

describe("deadline reminder policy", () => {
  it("opens Due Soon two calendar days ahead and Overdue from the next day", () => {
    const today = "2026-11-17";
    expect(reminderKind("2026-11-20", today)).toBeNull();
    expect(reminderKind("2026-11-19", today)).toBe("due_soon");
    expect(reminderKind("2026-11-17", today)).toBe("due_soon");
    expect(reminderKind("2026-11-16", today)).toBe("overdue");
    expect(reminderKind("2026-11-10", today)).toBe("overdue");
    // Long-stale deadlines are not reminded retroactively.
    expect(reminderKind("2026-11-09", today)).toBeNull();
  });

  it("uses the organization calendar day, not UTC", () => {
    // 18:29 UTC is still 16 Nov in UTC but 23:59 in Kolkata; 18:31 is 17 Nov.
    expect(localCalendarDate(new Date("2026-11-16T18:29:00Z"))).toBe(
      "2026-11-16",
    );
    expect(localCalendarDate(new Date("2026-11-16T18:31:00Z"))).toBe(
      "2026-11-17",
    );
  });

  it("deduplicates per task, recipient, deadline and reminder type", () => {
    const key = reminderKey("due_soon", "t1", "2026-11-19T00:00:00.000Z", "u1");
    expect(key).toBe("deadline:due_soon:t1:2026-11-19:u1");
    expect(reminderKey("overdue", "t1", "2026-11-19", "u1")).not.toBe(key);
    expect(reminderKey("due_soon", "t1", "2026-11-20", "u1")).not.toBe(key);
    expect(reminderKey("due_soon", "t1", "2026-11-19", "u2")).not.toBe(key);
  });

  it("never tells a visibility recipient that the next action is theirs", () => {
    const info = {
      title: "Prepare report",
      dueDate: "2026-11-17",
      projectName: "Fire Safety Week",
    };
    const own = reminderText("due_soon", info, "2026-11-17", {
      owner: "assignee",
    });
    expect(own.title).toBe("Task due today");
    expect(own.message).toContain("The next action is yours.");
    const watch = reminderText("overdue", info, "2026-11-18", {
      waitingOn: "the reviewer (R)",
    });
    expect(watch.title).toBe("Task overdue");
    expect(watch.message).toContain(
      "The next action is with the reviewer (R).",
    );
    expect(watch.message).not.toContain("yours");
  });
});

describe("workflow notification recipients", () => {
  const to = (action: string, extra = {}) =>
    taskEventDrafts(action, "Asha", project, task, extra).map((d) => [
      d.type,
      d.recipientId,
    ]);
  it("follows the authoritative responsibility for each event", () => {
    expect(to("task_assigned")).toEqual([["task_assigned", "emp"]]);
    expect(to("task_reassigned")).toEqual([["task_reassigned", "emp"]]);
    expect(to("assignment_rejected")).toEqual([["assignment_rejected", "mgr"]]);
    expect(to("task_submitted")).toEqual([["work_submitted", "rev"]]);
    expect(to("task_changes_requested")).toEqual([
      ["changes_requested", "emp"],
    ]);
    expect(to("task_completed")).toEqual([["submission_approved", "emp"]]);
    expect(to("blocker_reported", { resolverId: "res" })).toEqual([
      ["blocker_reported", "res"],
    ]);
    expect(to("blocker_resolver_changed", { resolverId: "res2" })).toEqual([
      ["blocker_resolver_changed", "res2"],
    ]);
    expect(to("blocker_resolved")).toEqual([["blocker_resolved", "emp"]]);
    expect(to("reviewer_unavailable")).toEqual([
      ["management_resolution", "mgr"],
    ]);
  });
  it("does not notify for events that need no one else's attention", () => {
    for (const action of [
      "assignment_accepted",
      "task_started",
      "task_progress",
      "task_resumed",
      "task_commented",
      "work_session_started",
    ])
      expect(to(action)).toEqual([]);
  });
});

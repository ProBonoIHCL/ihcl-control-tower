import { describe, it, expect } from "vitest";
import { commentSchema } from "../../src/lib/comment-validation";
import {
  presentActivity,
  activityTimestamp,
} from "../../src/lib/activity-presentation";
import { mayComment } from "../../src/lib/task-comments";
const base = {
  id: "event",
  action: "task_reassigned",
  actor: { id: "manager", name: "Manager" },
  createdAt: new Date("2026-11-01T05:30:00.123Z"),
  workSessionId: null,
  comment: null,
  details: {},
};
describe("comments and activity presentation", () => {
  it("validates plain-text comments, length and retry keys and rejects spoofed or workflow fields", () => {
    const data = {
      text: "  First line\nSecond line  ",
      requestId: "e861bb68-0481-4656-babb-9ca5ae41ddc7",
    };
    expect(commentSchema.parse(data).text).toBe("First line\nSecond line");
    for (const patch of [
      { text: "  " },
      { text: "x".repeat(3001) },
      { requestId: "not-a-uuid" },
      { authorId: "other" },
      { status: "completed" },
    ])
      expect(commentSchema.safeParse({ ...data, ...patch }).success).toBe(
        false,
      );
    expect(
      commentSchema.parse({ ...data, text: "<script>alert(1)</script>" }).text,
    ).toContain("<script>");
  });
  it("presents named changes without exposing internal metadata", () => {
    const shown = presentActivity({
      ...base,
      details: {
        previous: { assigneeId: "private-a", assigneeName: "Employee A" },
        next: { assigneeId: "private-b", assigneeName: "Employee B" },
        requestId: "private-key",
        arbitrary: { secret: "hidden" },
        reason: "Coverage",
      },
    });
    expect(shown.description).toBe(
      "Task reassigned from Employee A to Employee B.",
    );
    expect(shown.details).toContain(
      "Accountable owner: Employee A → Employee B",
    );
    expect(JSON.stringify(shown)).not.toMatch(/private-|hidden|arbitrary/);
    expect(shown.createdAt).toBe("2026-11-01T05:30:00.123Z");
  });
  it("uses persisted durations and review details without inventing work time or trusting unsafe links", () => {
    expect(
      presentActivity({
        ...base,
        action: "work_session_stopped",
        workSessionId: "s",
        details: { next: { recordedMilliseconds: 5100000 } },
      }).details,
    ).toContain("Recorded active time: 01:25:00");
    expect(
      presentActivity({
        ...base,
        action: "work_session_started",
        workSessionId: "s",
      }).details,
    ).toEqual([]);
    const submission = {
      id: "s",
      note: "Submitted evidence",
      reviewNote: "Add the missing drawing",
      deliverableUrl: "javascript:alert(1)",
    };
    expect(
      presentActivity({ ...base, action: "task_submitted" }, submission)
        .deliverableUrl,
    ).toBeNull();
    expect(
      presentActivity({ ...base, action: "task_changes_requested" }, submission)
        .details,
    ).toContain("Add the missing drawing");
  });
  it("uses organization time consistently across an unrelated DST transition", () => {
    expect(activityTimestamp("2026-11-01T05:30:00Z")).toContain("11:00:00");
    expect(activityTimestamp("2026-11-01T06:30:00Z")).toContain("12:00:00");
    expect(activityTimestamp("2026-11-01T06:30:00Z")).toContain("IST");
  });
  it("keeps read-only roles and closed work read-only while permitting communication on hold", () => {
    const task = {
        status: "in_progress",
        milestone: { status: "in_progress" },
      },
      actor = { role: "user", operationalRole: "employee" };
    expect(mayComment(actor, { status: "on_hold" }, task)).toBe(true);
    expect(
      mayComment(
        { ...actor, operationalRole: "department_head" },
        { status: "active" },
        task,
      ),
    ).toBe(false);
    expect(
      mayComment({ ...actor, role: "admin" }, { status: "active" }, task),
    ).toBe(false);
    expect(mayComment(actor, { status: "completed" }, task)).toBe(false);
    expect(
      mayComment(actor, { status: "active" }, { ...task, status: "cancelled" }),
    ).toBe(false);
  });
});

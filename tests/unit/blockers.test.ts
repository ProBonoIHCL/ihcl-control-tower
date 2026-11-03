import { describe, it, expect } from "vitest";
import { blockerSchema } from "../../src/lib/blocker-validation";
import { actionOwnerId } from "../../src/lib/assignment-rules";
describe("blocker rules", () => {
  it("requires meaningful notes, known types, versions and a named resolver; rejects forged ownership", () => {
    const valid = {
      action: "report",
      version: 1,
      type: "information",
      reason: "Awaiting a drawing",
      resolverId: "r",
    };
    expect(blockerSchema.safeParse(valid).success).toBe(true);
    for (const patch of [
      { reason: "  " },
      { resolverId: "" },
      { type: "fake" },
      { version: 0 },
      { actorId: "other" },
      { actionOwnerId: "other" },
    ])
      expect(blockerSchema.safeParse({ ...valid, ...patch }).success).toBe(
        false,
      );
    expect(
      blockerSchema.safeParse({
        action: "resolve",
        version: 1,
        blockerId: "b",
        note: " ",
      }).success,
    ).toBe(false);
    expect(
      blockerSchema.safeParse({
        action: "reassign",
        version: 1,
        blockerId: "b",
        resolverId: "r",
        reason: " ",
      }).success,
    ).toBe(false);
  });
  it("keeps terminal and invalid-assignment fallback ahead of resolver ownership", () => {
    const task = {
      status: "in_progress",
      assignmentStatus: "accepted",
      assigneeId: "a",
      reviewerId: "reviewer",
      blocker: {
        resolver: { id: "r", name: "Resolver" },
        resolverEligible: true,
      },
    };
    expect(actionOwnerId(task, "manager")).toBe("r");
    expect(actionOwnerId({ ...task, blocker: null }, "manager")).toBe("a");
    expect(actionOwnerId({ ...task, reviewerId: null }, "manager")).toBe(
      "manager",
    );
    expect(
      actionOwnerId(
        { ...task, assignmentStatus: "unassigned", assigneeId: null },
        "manager",
      ),
    ).toBe("manager");
    expect(
      actionOwnerId(
        { ...task, blocker: { ...task.blocker, resolverEligible: false } },
        "manager",
      ),
    ).toBe("manager");
    for (const status of ["completed", "cancelled"])
      expect(actionOwnerId({ ...task, status }, "manager")).toBeNull();
  });
});

import { describe, it, expect } from "vitest";
import {
  actionOwnerId,
  eligibleOperationalUser,
} from "../../src/lib/assignment-rules";
import { assignmentSchema } from "../../src/lib/assignment-validation";
describe("assignment ownership rules", () => {
  it("derives next action independently from accountable assignee and cancellation", () => {
    const task = {
      status: "open",
      assignmentStatus: "unassigned",
      assigneeId: null as string | null,
    };
    expect(actionOwnerId(task, "manager")).toBe("manager");
    for (const assignmentStatus of ["pending_acceptance", "accepted"])
      expect(
        actionOwnerId(
          { ...task, assignmentStatus, assigneeId: "employee" },
          "manager",
        ),
      ).toBe("employee");
    expect(
      actionOwnerId(
        { ...task, assignmentStatus: "rejected", assigneeId: "employee" },
        "new-manager",
      ),
    ).toBe("new-manager");
    expect(
      actionOwnerId({ ...task, status: "cancelled" }, "manager"),
    ).toBeNull();
  });
  it("restricts operational assignee/reviewer eligibility to ordinary Employee/Manager roles", () => {
    expect(
      eligibleOperationalUser({ role: "user", operationalRole: "employee" }),
    ).toBe(true);
    expect(
      eligibleOperationalUser({ role: "user", operationalRole: "manager" }),
    ).toBe(true);
    expect(
      eligibleOperationalUser({ role: "admin", operationalRole: "employee" }),
    ).toBe(false);
    expect(
      eligibleOperationalUser({
        role: "user",
        operationalRole: "department_head",
      }),
    ).toBe(false);
  });
  it("requires rejection reasons and revisions and rejects freely supplied owners", () => {
    expect(
      assignmentSchema.safeParse({ action: "reject", version: 1, reason: " " })
        .success,
    ).toBe(false);
    expect(assignmentSchema.safeParse({ action: "accept" }).success).toBe(
      false,
    );
    expect(
      assignmentSchema.safeParse({
        action: "assign",
        version: 1,
        assigneeId: "employee",
        currentActionOwnerId: "forged",
      }).success,
    ).toBe(false);
    expect(
      assignmentSchema.safeParse({
        action: "reject",
        version: 1,
        reason: "Competing priority",
      }).success,
    ).toBe(true);
  });
});

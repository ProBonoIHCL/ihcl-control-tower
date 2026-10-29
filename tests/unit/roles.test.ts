import { describe, expect, it } from "vitest";
import { hasPermission, primaryRole } from "../../src/lib/roles";
describe("explicit account and directory permissions", () => {
  it("derives the Administrator primary role only from Better Auth", () => {
    expect(primaryRole({ role: "admin", operationalRole: "manager" })).toBe(
      "administrator",
    );
    expect(
      primaryRole({ role: "user", operationalRole: "administrator" }),
    ).toBe("employee");
  });
  it.each(["employee", "manager", "department_head"])(
    "does not grant account, team or role administration to %s",
    (operationalRole) => {
      for (const permission of [
        "accounts:manage",
        "teams:manage",
        "memberships:manage",
        "roles:assign",
        "activity:read",
      ] as const)
        expect(
          hasPermission({ role: "user", operationalRole }, permission),
        ).toBe(false);
    },
  );
  it("allows department-wide directory visibility only to Department Heads and administrators", () => {
    expect(
      hasPermission(
        { role: "user", operationalRole: "department_head" },
        "directory:all",
      ),
    ).toBe(true);
    expect(
      hasPermission(
        { role: "user", operationalRole: "manager" },
        "directory:all",
      ),
    ).toBe(false);
    expect(
      hasPermission(
        { role: "admin", operationalRole: "employee" },
        "directory:all",
      ),
    ).toBe(true);
  });
});

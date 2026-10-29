import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  projectMutationSchema,
} from "../../src/lib/project-validation";
import {
  canCreateProject,
  isProjectManager,
  isOverdue,
  localCalendarDate,
  formatCalendarDate,
} from "../../src/lib/project-rules";
describe("project dates, inputs and role rules", () => {
  const manager = { id: "manager", role: "user", operationalRole: "manager" };
  it("keeps administrator identity authority separate from project authority", () => {
    expect(canCreateProject(manager)).toBe(true);
    expect(
      canCreateProject({ role: "user", operationalRole: "department_head" }),
    ).toBe(true);
    expect(
      canCreateProject({ role: "admin", operationalRole: "manager" }),
    ).toBe(false);
    expect(isProjectManager(manager, { managerId: "someone-else" })).toBe(
      false,
    );
    expect(isProjectManager(manager, { managerId: manager.id })).toBe(true);
  });
  it("uses the organization calendar boundary and never expires today's deadline early", () => {
    expect(localCalendarDate(new Date("2026-10-29T18:29:59Z"))).toBe(
      "2026-10-29",
    );
    expect(localCalendarDate(new Date("2026-10-29T18:30:00Z"))).toBe(
      "2026-10-30",
    );
    expect(
      isOverdue("2026-10-29", "active", new Date("2026-10-29T18:29:59Z")),
    ).toBe(false);
    expect(
      isOverdue("2026-10-29", "active", new Date("2026-10-29T18:30:00Z")),
    ).toBe(true);
    expect(isOverdue("2020-01-01", "completed")).toBe(false);
    expect(isOverdue("2020-01-01", "cancelled")).toBe(false);
    expect(formatCalendarDate("2026-10-29")).toBe("29 Oct 2026");
  });
  it("rejects impossible dates, inverted dates and injected privileged fields", () => {
    expect(
      createProjectSchema.safeParse({
        name: "Project",
        targetDate: "2026-02-30",
      }).success,
    ).toBe(false);
    expect(
      createProjectSchema.safeParse({
        name: "Project",
        startDate: "2026-12-01",
        targetDate: "2026-11-01",
      }).success,
    ).toBe(false);
    expect(
      createProjectSchema.safeParse({
        name: "Project",
        targetDate: "2026-12-01",
        creatorId: "forged",
      }).success,
    ).toBe(false);
    expect(
      createProjectSchema.safeParse({
        name: "Project",
        targetDate: "2028-02-29",
      }).success,
    ).toBe(true);
  });
  it("requires explicit cancellation reasons and a project revision", () => {
    const input = {
      action: "milestone",
      version: 1,
      milestone: {
        name: "Checkpoint",
        targetDate: "2026-12-01",
        status: "cancelled",
      },
    };
    expect(projectMutationSchema.safeParse(input).success).toBe(false);
    expect(
      projectMutationSchema.safeParse({
        ...input,
        milestone: {
          ...input.milestone,
          cancellationReason: "Scope withdrawn",
        },
      }).success,
    ).toBe(true);
    expect(
      projectMutationSchema.safeParse({ action: "transfer", managerId: "new" })
        .success,
    ).toBe(false);
  });
});

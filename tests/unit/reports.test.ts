import { describe, it, expect } from "vitest";
import {
  canViewReports,
  reportingWeek,
  taskCompletion,
} from "../../src/lib/report-rules";
describe("management reporting rules", () => {
  it("uses the primary role, preserving administrator operational separation", () => {
    expect(canViewReports({ role: "user", operationalRole: "manager" })).toBe(
      true,
    );
    expect(
      canViewReports({ role: "user", operationalRole: "department_head" }),
    ).toBe(true);
    expect(canViewReports({ role: "user", operationalRole: "employee" })).toBe(
      false,
    );
    expect(canViewReports({ role: "admin", operationalRole: "manager" })).toBe(
      false,
    );
  });
  it("uses Monday-Sunday organization dates and half-open UTC boundaries", () => {
    const week = reportingWeek(new Date("2026-11-03T06:30:00Z"));
    expect(week.startDate).toBe("2026-11-02");
    expect(week.endDate).toBe("2026-11-08");
    expect(week.start.toISOString()).toBe("2026-11-01T18:30:00.000Z");
    expect(week.end.toISOString()).toBe("2026-11-08T18:30:00.000Z");
    expect(reportingWeek(new Date("2026-11-01T18:29:59Z")).startDate).toBe(
      "2026-10-26",
    );
    expect(reportingWeek(new Date("2026-11-01T18:30:00Z")).startDate).toBe(
      "2026-11-02",
    );
  });
  it("labels no eligible leaf tasks separately and rounds factual task completion", () => {
    expect(taskCompletion(0, 0)).toBeNull();
    expect(taskCompletion(0, 4)).toBe(0);
    expect(taskCompletion(1, 3)).toBe(33);
    expect(taskCompletion(3, 3)).toBe(100);
  });
});

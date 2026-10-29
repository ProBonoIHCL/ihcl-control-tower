import { describe, expect, it } from "vitest";
import { readEnvironment } from "../../src/lib/env";

describe("environment validation", () => {
  it("accepts a PostgreSQL connection URL", () => {
    expect(
      readEnvironment({
        DATABASE_URL: "postgresql://local:local@localhost:55438/control_tower",
      }).DATABASE_URL,
    ).toContain("postgresql:");
  });
  it.each([undefined, "", "https://example.com", "not-a-url-secret"])(
    "rejects invalid database configuration without echoing the value",
    (DATABASE_URL) => {
      expect(() => readEnvironment({ DATABASE_URL })).toThrow(
        "Set DATABASE_URL to a valid PostgreSQL connection URL.",
      );
    },
  );
});

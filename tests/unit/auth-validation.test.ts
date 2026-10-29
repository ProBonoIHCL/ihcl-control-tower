import { describe, expect, it } from "vitest";
import { readAuthEnvironment } from "../../src/lib/auth-environment";
import {
  createUserSchema,
  passwordSchema,
} from "../../src/lib/auth-validation";

describe("authentication configuration", () => {
  const secret = "test-only-secret-for-configuration-validation";
  it("requires a private secret and a safe deployment origin", () => {
    expect(() =>
      readAuthEnvironment({
        BETTER_AUTH_SECRET: "short",
        BETTER_AUTH_URL: "http://localhost:3000",
      }),
    ).toThrow();
    expect(() =>
      readAuthEnvironment({
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "http://example.com",
      }),
    ).toThrow();
    expect(
      readAuthEnvironment({
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "https://internal.example",
      }).BETTER_AUTH_URL,
    ).toBe("https://internal.example");
  });
  it("enforces password length and cannot accept role injection", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(
      createUserSchema.safeParse({
        name: "User",
        email: "user@example.test",
        password: secret,
        role: "admin",
      }).success,
    ).toBe(false);
  });
});

import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createAuth } from "../../src/lib/auth-config";
import { bootstrapAdministrator } from "../../src/lib/account-admin";

const state = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: undefined as unknown,
}));
vi.mock("@/lib/db", () => ({ getDatabase: () => state.db }));
vi.mock("@/lib/auth", () => ({ getAuth: () => state.auth }));
import {
  POST as AUTH,
  GET as AUTH_GET,
} from "../../src/app/api/auth/[...all]/route";
import { GET as LIST, POST as CREATE } from "../../src/app/api/users/route";
import { POST as UPDATE } from "../../src/app/api/users/[id]/route";

const url = process.env.BETTER_AUTH_URL!;
const databaseUrl = process.env.DATABASE_URL!;
if (!new URL(databaseUrl).pathname.startsWith("/ihcl_ss_m02_test_"))
  throw new Error(
    "Use npm run test:auth; integration tests require a disposable database.",
  );
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const auth = createAuth(db);
const password = randomBytes(24).toString("hex");
let adminCookie = "";
let adminId = "";
let userId = "";
let ip = 1;
function request(path: string, body?: unknown, cookie = "", origin = url) {
  return new Request(`${url}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      Cookie: cookie,
      "x-real-ip": `192.0.2.${ip++}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function signIn(email: string, credential = password) {
  const response = await AUTH(
    request("/api/auth/sign-in/email", { email, password: credential }),
  );
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { response, cookie };
}
async function update(id: string, body: unknown, cookie = adminCookie) {
  return UPDATE(request(`/api/users/${id}`, body, cookie), {
    params: Promise.resolve({ id }),
  });
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  const existing = await auth.api.createUser({
    body: {
      name: "Existing User",
      email: "existing@control-tower.test",
      password,
    },
  });
  await expect(
    bootstrapAdministrator(db, {
      name: "Existing User",
      email: existing.user.email,
      password,
    }),
  ).rejects.toThrow("never promotes");
  expect(
    (await db.user.findUniqueOrThrow({ where: { id: existing.user.id } })).role,
  ).toBe("user");
  const bootstrapInput = {
    name: "Integration Administrator",
    email: "admin@control-tower.test",
    password,
  };
  const attempts = await Promise.allSettled([
    bootstrapAdministrator(db, bootstrapInput),
    bootstrapAdministrator(db, bootstrapInput),
  ]);
  expect(
    attempts.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(
    attempts.filter((result) => result.status === "rejected"),
  ).toHaveLength(1);
  const success = attempts.find((result) => result.status === "fulfilled");
  if (!success || success.status !== "fulfilled")
    throw new Error("Bootstrap failed.");
  const administrator = success.value;
  adminId = administrator.id;
  adminCookie = (await signIn(administrator.email)).cookie;
});
afterAll(async () => {
  await db.$disconnect();
});

describe("real PostgreSQL authentication and account administration", () => {
  it("sets Secure cookies for an HTTPS deployment origin", async () => {
    const secureOrigin = "https://control-tower.test";
    const secureAuth = createAuth(db, {
      ...process.env,
      BETTER_AUTH_URL: secureOrigin,
    });
    const response = await secureAuth.handler(
      new Request(`${secureOrigin}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: secureOrigin,
          "x-real-ip": "192.0.2.250",
        },
        body: JSON.stringify({ email: "admin@control-tower.test", password }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toMatch(/; secure/i);
  });
  it("bootstraps once without overwriting or promoting accounts", async () => {
    await expect(
      bootstrapAdministrator(db, {
        name: "Other",
        email: "other@control-tower.test",
        password,
      }),
    ).rejects.toThrow("already exists");
    expect(await db.user.count({ where: { role: "admin" } })).toBe(1);
  });
  it("signs in with database-backed HttpOnly persistent sessions and hashed passwords", async () => {
    const { response, cookie } = await signIn("admin@control-tower.test");
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toMatch(/httponly/i);
    expect(response.headers.get("set-cookie")).toMatch(/samesite=lax/i);
    expect(response.headers.get("set-cookie")).toMatch(/max-age=/i);
    expect(cookie).toContain("session_token");
    expect(
      await db.session.count({ where: { userId: adminId } }),
    ).toBeGreaterThan(0);
    const account = await db.account.findFirstOrThrow({
      where: { userId: adminId },
    });
    expect(account.password).not.toBe(password);
    expect(account.password!.length).toBeGreaterThan(50);
  });
  it("uses the same safe response for missing users and invalid passwords", async () => {
    const invalid = await signIn(
      "admin@control-tower.test",
      "incorrect-password",
    );
    const missing = await signIn("missing@control-tower.test");
    expect(invalid.response.status).toBe(401);
    expect(await invalid.response.json()).toEqual(
      await missing.response.json(),
    );
  });
  it("denies unauthenticated account access and cross-origin changes", async () => {
    expect((await LIST(request("/api/users"))).status).toBe(401);
    expect(
      (
        await CREATE(
          request(
            "/api/users",
            { name: "User", email: "x@control-tower.test", password },
            adminCookie,
            "https://untrusted.example",
          ),
        )
      ).status,
    ).toBe(403);
  });
  it("allows administrators to create only normal users and rejects weak passwords", async () => {
    expect(
      (
        await CREATE(
          request(
            "/api/users",
            {
              name: "Weak",
              email: "weak@control-tower.test",
              password: "short",
            },
            adminCookie,
          ),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await CREATE(
          request(
            "/api/users",
            {
              name: "Escalated",
              email: "escalated@control-tower.test",
              password,
              role: "admin",
            },
            adminCookie,
          ),
        )
      ).status,
    ).toBe(400);
    const response = await CREATE(
      request(
        "/api/users",
        { name: "Employee", email: "user@control-tower.test", password },
        adminCookie,
      ),
    );
    expect(response.status).toBe(201);
    userId = (await response.json()).id;
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: userId } })).role,
    ).toBe("user");
    expect((await signIn("user@control-tower.test")).response.status).toBe(200);
  });
  it("denies ordinary users every administrative API", async () => {
    const { cookie } = await signIn("user@control-tower.test");
    expect((await LIST(request("/api/users", undefined, cookie))).status).toBe(
      403,
    );
    expect(
      (
        await CREATE(
          request(
            "/api/users",
            { name: "No", email: "no@control-tower.test", password },
            cookie,
          ),
        )
      ).status,
    ).toBe(403);
    expect((await update(adminId, { action: "disable" }, cookie)).status).toBe(
      403,
    );
    expect(
      (await update(adminId, { action: "reset-password", password }, cookie))
        .status,
    ).toBe(403);
  });
  it("disables accounts, revokes existing sessions, blocks login and can reactivate", async () => {
    const { cookie } = await signIn("user@control-tower.test");
    expect((await update(userId, { action: "disable" })).status).toBe(200);
    expect(await db.session.count({ where: { userId } })).toBe(0);
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie }) }),
    ).toBeNull();
    expect((await signIn("user@control-tower.test")).response.status).toBe(401);
    expect((await update(userId, { action: "reactivate" })).status).toBe(200);
    expect((await signIn("user@control-tower.test")).response.status).toBe(200);
  });
  it("protects the last active administrator", async () => {
    const response = await update(adminId, { action: "disable" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain(
      "last active administrator",
    );
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: adminId } })).banned,
    ).toBe(false);
  });
  it("supports authorized password recovery and revokes all recovered-user sessions", async () => {
    const { cookie } = await signIn("user@control-tower.test");
    const recovered = randomBytes(24).toString("hex");
    expect(
      (await update(userId, { action: "reset-password", password: recovered }))
        .status,
    ).toBe(200);
    expect(await db.session.count({ where: { userId } })).toBe(0);
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie }) }),
    ).toBeNull();
    expect((await signIn("user@control-tower.test")).response.status).toBe(401);
    expect(
      (await signIn("user@control-tower.test", recovered)).response.status,
    ).toBe(200);
    await update(userId, { action: "reset-password", password });
  });
  it("changes passwords after verifying the current credential and revokes other sessions", async () => {
    const { cookie } = await signIn("user@control-tower.test");
    await signIn("user@control-tower.test");
    const replacement = randomBytes(24).toString("hex");
    expect(
      (
        await AUTH(
          request(
            "/api/auth/change-password",
            {
              currentPassword: "incorrect",
              newPassword: replacement,
              revokeOtherSessions: true,
            },
            cookie,
          ),
        )
      ).status,
    ).toBeGreaterThanOrEqual(400);
    expect(
      (
        await AUTH(
          request(
            "/api/auth/change-password",
            {
              currentPassword: password,
              newPassword: replacement,
              revokeOtherSessions: true,
            },
            cookie,
          ),
        )
      ).status,
    ).toBe(200);
    expect(await db.session.count({ where: { userId } })).toBe(1);
    expect((await signIn("user@control-tower.test")).response.status).toBe(401);
    expect(
      (await signIn("user@control-tower.test", replacement)).response.status,
    ).toBe(200);
    await update(userId, { action: "reset-password", password });
  });
  it("invalidates sessions on logout and rejects expired database sessions", async () => {
    const { cookie } = await signIn("user@control-tower.test");
    expect((await AUTH(request("/api/auth/sign-out", {}, cookie))).status).toBe(
      200,
    );
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie }) }),
    ).toBeNull();
    const next = await signIn("user@control-tower.test");
    await db.session.updateMany({
      where: { userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(
      await auth.api.getSession({
        headers: new Headers({ cookie: next.cookie }),
      }),
    ).toBeNull();
  });
  it("blocks signup, public recovery, role changes, deletion and impersonation", async () => {
    for (const path of [
      "/sign-up/email",
      "/request-password-reset",
      "/reset-password",
      "/admin/create-user",
      "/admin/impersonate-user",
      "/admin/remove-user",
      "/admin/set-role",
    ]) {
      expect(
        (await AUTH(request(`/api/auth${path}`, {}, adminCookie))).status,
      ).toBe(404);
    }
  });
  it("enforces login throttling stored in PostgreSQL", async () => {
    let response: Response | undefined;
    for (let attempt = 0; attempt < 11; attempt++) {
      const req = request("/api/auth/sign-in/email", {
        email: "missing@control-tower.test",
        password,
      });
      req.headers.set("x-real-ip", "198.51.100.77");
      response = await AUTH(req);
    }
    expect(response!.status).toBe(429);
    expect(await db.rateLimit.count()).toBeGreaterThan(0);
  });
  it("rejects cross-origin auth requests without changing account state", async () => {
    const req = request(
      "/api/auth/change-password",
      {
        currentPassword: password,
        newPassword: randomBytes(24).toString("hex"),
      },
      adminCookie,
      "https://untrusted.example",
    );
    expect((await AUTH(req)).status).toBe(403);
    expect((await signIn("admin@control-tower.test")).response.status).toBe(
      200,
    );
  });
  it("retrieves a real current user on every session request", async () => {
    const response = await AUTH_GET(
      request("/api/auth/get-session", undefined, adminCookie),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).user.id).toBe(adminId);
  });
});

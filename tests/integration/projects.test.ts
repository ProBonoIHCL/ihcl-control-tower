import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createAuth } from "../../src/lib/auth-config";
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: undefined as unknown,
}));
vi.mock("@/lib/db", () => ({ getDatabase: () => state.db }));
vi.mock("@/lib/auth", () => ({ getAuth: () => state.auth }));
import { POST as AUTH } from "../../src/app/api/auth/[...all]/route";
import { POST as CREATE, GET as LIST } from "../../src/app/api/projects/route";
import {
  POST as UPDATE,
  GET as DETAIL,
} from "../../src/app/api/projects/[id]/route";
import { POST as ROLE } from "../../src/app/api/users/[id]/role/route";
import { POST as ACCOUNT } from "../../src/app/api/users/[id]/route";
const origin = process.env.BETTER_AUTH_URL!;
if (
  !new URL(process.env.DATABASE_URL!).pathname.startsWith("/ihcl_ss_m02_test_")
)
  throw new Error("Use the disposable database runner.");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const auth = createAuth(db);
const password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let manager: Identity,
  other: Identity,
  third: Identity,
  employee: Identity,
  head: Identity,
  admin: Identity;
let ip = 1;
function request(
  body: unknown | undefined,
  cookie = "",
  path = "/api/projects",
) {
  return new Request(`${origin}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie,
      "x-real-ip": `198.51.100.${ip++}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const context = (id: string) => ({ params: Promise.resolve({ id }) });
async function identity(name: string, role = "employee"): Promise<Identity> {
  const created = await auth.api.createUser({
    body: {
      name: `M04 ${name}`,
      email: `m04-${name}@control-tower.test`,
      password,
      role: role === "administrator" ? "admin" : "user",
    },
  });
  if (role === "manager" || role === "department_head")
    await db.user.update({
      where: { id: created.user.id },
      data: { operationalRole: role },
    });
  const signed = await AUTH(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-real-ip": `203.0.113.${ip++}`,
      },
      body: JSON.stringify({ email: created.user.email, password }),
    }),
  );
  expect(signed.status).toBe(200);
  return {
    id: created.user.id,
    cookie: signed.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
      .join("; "),
  };
}
async function create(who = manager, extra = {}) {
  return CREATE(
    request(
      { name: "Delivery project", targetDate: "2026-12-31", ...extra },
      who.cookie,
    ),
  );
}
async function project(who = manager, extra = {}) {
  const response = await create(who, extra);
  expect(response.status).toBe(201);
  return (await response.json()).id as string;
}
async function change(
  id: string,
  body: object,
  who = manager,
  version?: number,
) {
  const current =
    version ?? (await db.project.findUniqueOrThrow({ where: { id } })).version;
  return UPDATE(
    request({ version: current, ...body }, who.cookie),
    context(id),
  );
}
async function detail(id: string, who = manager) {
  return DETAIL(request(undefined, who.cookie), context(id));
}
async function milestone(id: string, extra = {}) {
  const response = await change(id, {
    action: "milestone",
    milestone: {
      name: "Required checkpoint",
      targetDate: "2026-12-01",
      ...extra,
    },
  });
  expect(response.status).toBe(200);
  return (
    await db.milestone.findFirstOrThrow({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
    })
  ).id;
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  admin = await identity("admin", "administrator");
  manager = await identity("manager", "manager");
  other = await identity("other", "manager");
  third = await identity("third", "manager");
  employee = await identity("employee");
  head = await identity("head", "department_head");
});
afterAll(async () => {
  await db.$disconnect();
});
describe("project-scoped PostgreSQL workflows", () => {
  it("denies unauthenticated reads and writes", async () => {
    expect((await LIST(request(undefined))).status).toBe(401);
    expect((await CREATE(request({}))).status).toBe(401);
  });
  it("creates real projects with creator and permanent initial manager membership", async () => {
    const id = await project();
    const row = await db.project.findUniqueOrThrow({
      where: { id },
      include: { members: true },
    });
    expect(row.creatorId).toBe(manager.id);
    expect(row.managerId).toBe(manager.id);
    expect(row.status).toBe("planned");
    expect(row.members[0].userId).toBe(manager.id);
    expect(
      (await change(id, { action: "remove_member", userId: manager.id }))
        .status,
    ).toBe(409);
  });
  it("rejects employee/admin project creation and forged manager assignments", async () => {
    expect((await create(employee)).status).toBe(403);
    expect((await create(admin)).status).toBe(403);
    expect((await create(manager, { managerId: other.id })).status).toBe(403);
  });
  it("lets a Department Head create under an eligible Manager and view all projects without general edit authority", async () => {
    const id = await project(head, { managerId: other.id });
    expect((await detail(id, head)).status).toBe(200);
    expect(
      (
        await change(
          id,
          { action: "edit", name: "Forged", targetDate: "2026-12-31" },
          head,
        )
      ).status,
    ).toBe(403);
    expect((await detail(id, manager)).status).toBe(404);
    expect((await detail(id, admin)).status).toBe(404);
    const list = await (await LIST(request(undefined, head.cookie))).json();
    expect(list.projects.some((p: { id: string }) => p.id === id)).toBe(true);
  });
  it("edits only the designated manager's project and hides inaccessible URLs", async () => {
    const id = await project();
    expect(
      (
        await change(id, {
          action: "edit",
          name: "Updated project",
          description: "Real data",
          startDate: "2026-10-01",
          targetDate: "2026-12-30",
        })
      ).status,
    ).toBe(200);
    expect(
      (await change(id, { action: "status", status: "active" }, other)).status,
    ).toBe(404);
    expect((await detail(id, employee)).status).toBe(404);
    expect((await db.project.findUniqueOrThrow({ where: { id } })).name).toBe(
      "Updated project",
    );
  });
  it("enforces member access immediately with the same session and retains removed membership history", async () => {
    const id = await project();
    expect(
      (await change(id, { action: "add_member", userId: employee.id })).status,
    ).toBe(200);
    expect((await detail(id, employee)).status).toBe(200);
    expect(
      (await change(id, { action: "add_member", userId: employee.id })).status,
    ).toBe(409);
    expect(
      (await change(id, { action: "remove_member", userId: employee.id }))
        .status,
    ).toBe(200);
    expect((await detail(id, employee)).status).toBe(404);
    expect(
      (
        await db.projectMembership.findUniqueOrThrow({
          where: { projectId_userId: { projectId: id, userId: employee.id } },
        })
      ).removedAt,
    ).not.toBeNull();
    expect(
      (await change(id, { action: "add_member", userId: employee.id })).status,
    ).toBe(200);
  });
  it("gives no inherited project access from team membership", async () => {
    const id = await project();
    const team = await db.team.create({
      data: {
        name: "M04 team",
        nameKey: "m04 team",
        members: { create: [{ userId: manager.id }, { userId: employee.id }] },
      },
    });
    expect(team.id).toBeTruthy();
    expect((await detail(id, employee)).status).toBe(404);
  });
  it("allows administrator membership to view without operational edits", async () => {
    const id = await project();
    await change(id, { action: "add_member", userId: admin.id });
    expect((await detail(id, admin)).status).toBe(200);
    expect(
      (await change(id, { action: "status", status: "active" }, admin)).status,
    ).toBe(403);
  });
  it("transfers management with immediate old/new session enforcement and attributed history", async () => {
    const id = await project();
    expect(
      (await change(id, { action: "transfer", managerId: other.id })).status,
    ).toBe(200);
    expect(
      (await change(id, { action: "status", status: "active" })).status,
    ).toBe(403);
    expect(
      (await change(id, { action: "status", status: "active" }, other)).status,
    ).toBe(200);
    expect((await detail(id)).status).toBe(200);
    const record = await db.adminActivity.findFirstOrThrow({
      where: { projectId: id, action: "project_manager_transferred" },
    });
    expect(record.actorId).toBe(manager.id);
    expect(record.subjectUserId).toBe(other.id);
    expect(record.details).toMatchObject({
      previousManagerId: manager.id,
      managerId: other.id,
    });
  });
  it("allows Head transfer but rejects ineligible and inactive incoming managers", async () => {
    const id = await project();
    expect(
      (await change(id, { action: "transfer", managerId: employee.id }, head))
        .status,
    ).toBe(409);
    expect(
      (await change(id, { action: "transfer", managerId: head.id }, head))
        .status,
    ).toBe(409);
    await db.user.update({ where: { id: third.id }, data: { banned: true } });
    expect(
      (await change(id, { action: "transfer", managerId: third.id }, head))
        .status,
    ).toBe(409);
    await db.user.update({ where: { id: third.id }, data: { banned: false } });
    expect(
      (await change(id, { action: "transfer", managerId: other.id }, head))
        .status,
    ).toBe(200);
  });
  it("rejects simultaneous conflicting transfers", async () => {
    const id = await project();
    const version = (await db.project.findUniqueOrThrow({ where: { id } }))
      .version;
    const results = await Promise.all([
      change(id, { action: "transfer", managerId: other.id }, head, version),
      change(id, { action: "transfer", managerId: third.id }, head, version),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.adminActivity.count({
        where: { projectId: id, action: "project_manager_transferred" },
      }),
    ).toBe(1);
  });
  it("blocks role changes and disabling managers of open projects", async () => {
    await project();
    expect(
      (
        await ROLE(
          request({ role: "employee" }, admin.cookie),
          context(manager.id),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await ACCOUNT(
          request({ action: "disable" }, admin.cookie),
          context(manager.id),
        )
      ).status,
    ).toBe(409);
  });
  it("changes authority on subsequent requests with an existing cookie", async () => {
    const fresh = await identity("role-change", "manager");
    const id = await project(fresh);
    await change(id, { action: "status", status: "completed" }, fresh);
    expect(
      (
        await ROLE(
          request({ role: "employee" }, admin.cookie),
          context(fresh.id),
        )
      ).status,
    ).toBe(200);
    expect((await create(fresh)).status).toBe(403);
    expect((await detail(id, fresh)).status).toBe(200);
  });
  it("creates, edits, reorders and completes milestones with delivery criteria", async () => {
    const id = await project();
    const first = await milestone(id);
    const second = await milestone(id, {
      name: "Second checkpoint",
      required: false,
    });
    expect(
      (
        await change(id, {
          action: "milestone",
          milestoneId: first,
          milestone: {
            name: "Signed off",
            targetDate: "2026-12-02",
            acceptanceCriteria: "- Evidence retained\n- Owner confirmed",
            status: "completed",
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (await change(id, { action: "reorder", milestoneIds: [second, first] }))
        .status,
    ).toBe(200);
    const rows = await db.milestone.findMany({
      where: { projectId: id },
      orderBy: { position: "asc" },
    });
    expect(rows.map((r) => r.id)).toEqual([second, first]);
    expect(rows[1].status).toBe("completed");
    expect(
      (await change(id, { action: "reorder", milestoneIds: [first, first] }))
        .status,
    ).toBe(400);
    const another = await project();
    expect(
      (
        await change(another, {
          action: "milestone",
          milestoneId: first,
          milestone: { name: "Stolen", targetDate: "2026-12-01" },
        })
      ).status,
    ).toBe(404);
  });
  it("never silently delivers unfinished or cancelled required milestones", async () => {
    const id = await project();
    const m = await milestone(id);
    expect(
      (await change(id, { action: "status", status: "completed" })).status,
    ).toBe(409);
    expect(
      (
        await change(id, {
          action: "milestone",
          milestoneId: m,
          milestone: {
            name: "Required checkpoint",
            targetDate: "2026-12-01",
            status: "cancelled",
            cancellationReason: "Withdrawn",
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (await change(id, { action: "status", status: "completed" })).status,
    ).toBe(409);
    expect(
      (
        await change(id, {
          action: "milestone",
          milestoneId: m,
          milestone: {
            name: "Required checkpoint",
            targetDate: "2026-12-01",
            status: "completed",
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (await change(id, { action: "status", status: "completed" })).status,
    ).toBe(200);
    expect(
      (await change(id, { action: "status", status: "active" })).status,
    ).toBe(409);
    expect(
      (await change(id, { action: "add_member", userId: employee.id })).status,
    ).toBe(409);
  });
  it("requires explicit milestone cancellations before project cancellation and retains terminal history", async () => {
    const id = await project();
    const m = await milestone(id);
    expect(
      (await change(id, { action: "status", status: "cancelled" })).status,
    ).toBe(409);
    expect(
      (
        await change(id, {
          action: "milestone",
          milestoneId: m,
          milestone: {
            name: "Required checkpoint",
            targetDate: "2026-12-01",
            status: "cancelled",
          },
        })
      ).status,
    ).toBe(400);
    await change(id, {
      action: "milestone",
      milestoneId: m,
      milestone: {
        name: "Required checkpoint",
        targetDate: "2026-12-01",
        status: "cancelled",
        cancellationReason: "Funding withdrawn",
      },
    });
    expect(
      (await change(id, { action: "status", status: "cancelled" })).status,
    ).toBe(200);
    expect((await detail(id)).status).toBe(200);
    expect(
      (
        await change(id, {
          action: "edit",
          name: "Overwritten",
          targetDate: "2026-12-01",
        })
      ).status,
    ).toBe(409);
    expect(
      (await db.milestone.findUniqueOrThrow({ where: { id: m } })).status,
    ).toBe("cancelled");
  });
  it("filters and searches only authorized projects with bounded pagination and no account data leakage", async () => {
    const id = await project(manager, { name: "Distinct search project" });
    await change(id, { action: "status", status: "active" });
    const result = await LIST(
      request(
        undefined,
        manager.cookie,
        "/api/projects?q=Distinct&status=active",
      ),
    );
    const data = await result.json();
    expect(data.projects.map((p: { id: string }) => p.id)).toEqual([id]);
    expect(JSON.stringify(data)).not.toContain("@control-tower.test");
    const hidden = await LIST(
      request(undefined, employee.cookie, "/api/projects?q=Distinct"),
    );
    expect((await hidden.json()).projects).toEqual([]);
  });
  it("denies disabled members using their previous session cookie", async () => {
    const disabled = await identity("disabled");
    const id = await project();
    await change(id, { action: "add_member", userId: disabled.id });
    expect(
      (
        await ACCOUNT(
          request({ action: "disable" }, admin.cookie),
          context(disabled.id),
        )
      ).status,
    ).toBe(200);
    expect((await detail(id, disabled)).status).toBe(401);
    expect(
      (await change(id, { action: "add_member", userId: disabled.id })).status,
    ).toBe(409);
  });
  it("rejects forged actor fields, stale revisions and cross-origin mutations", async () => {
    const id = await project();
    const version = (await db.project.findUniqueOrThrow({ where: { id } }))
      .version;
    expect(
      (
        await change(id, {
          action: "status",
          status: "active",
          actorId: admin.id,
        })
      ).status,
    ).toBe(400);
    await change(id, { action: "status", status: "active" });
    expect(
      (
        await change(
          id,
          { action: "status", status: "on_hold" },
          manager,
          version,
        )
      ).status,
    ).toBe(409);
    const req = request(
      { name: "Bad", targetDate: "2026-12-01" },
      manager.cookie,
    );
    req.headers.set("origin", "https://untrusted.test");
    expect((await CREATE(req)).status).toBe(403);
  });
  it("serializes manager transfers against administrator account deactivation", async () => {
    const incoming = await identity("race-incoming", "manager");
    const id = await project();
    const version = (await db.project.findUniqueOrThrow({ where: { id } }))
      .version;
    const results = await Promise.all([
      change(id, { action: "transfer", managerId: incoming.id }, head, version),
      ACCOUNT(
        request({ action: "disable" }, admin.cookie),
        context(incoming.id),
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const current = await db.project.findUniqueOrThrow({
      where: { id },
      include: { manager: true },
    });
    expect(current.manager.banned).toBe(false);
    expect(current.manager.operationalRole).toBe("manager");
  });
  it("persists project, milestones and calendar dates across fresh database clients", async () => {
    const id = await project(manager, { startDate: "2026-10-29" });
    const milestoneId = await milestone(id);
    const fresh = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
    try {
      const row = await fresh.project.findUniqueOrThrow({
        where: { id },
        include: { milestones: true, members: true },
      });
      expect(row.startDate?.toISOString()).toBe("2026-10-29T00:00:00.000Z");
      expect(row.targetDate.toISOString()).toBe("2026-12-31T00:00:00.000Z");
      expect(row.milestones[0].id).toBe(milestoneId);
      expect(row.members[0].userId).toBe(manager.id);
    } finally {
      await fresh.$disconnect();
    }
  });
});

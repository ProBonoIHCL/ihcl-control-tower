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
import { POST as PROJECT } from "../../src/app/api/projects/route";
import { POST as PROJECT_UPDATE } from "../../src/app/api/projects/[id]/route";
import { POST as TASK } from "../../src/app/api/projects/[id]/tasks/route";
import {
  POST as TASK_UPDATE,
  GET as DETAIL,
} from "../../src/app/api/projects/[id]/tasks/[taskId]/route";
import { POST as ASSIGN } from "../../src/app/api/projects/[id]/tasks/[taskId]/assignment/route";
import { GET as MY_WORK } from "../../src/app/api/my-work/route";
import { POST as ACCOUNT } from "../../src/app/api/users/[id]/route";
import { POST as ROLE } from "../../src/app/api/users/[id]/role/route";
const origin = process.env.BETTER_AUTH_URL!;
if (
  !new URL(process.env.DATABASE_URL!).pathname.startsWith("/ihcl_ss_m02_test_")
)
  throw new Error("Use the isolated database runner.");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const auth = createAuth(db),
  password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let manager: Identity,
  a: Identity,
  b: Identity,
  other: Identity,
  head: Identity,
  admin: Identity;
let ip = 1;
function request(body?: unknown, who?: Identity) {
  return new Request(`${origin}/api/my-work`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: who?.cookie ?? "",
      "x-real-ip": `192.0.2.${ip++}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const ctx = (id: string, taskId?: string) => ({
  params: Promise.resolve({ id, taskId: taskId! }),
});
async function identity(name: string, role = "employee"): Promise<Identity> {
  const made = await auth.api.createUser({
    body: {
      name: `M06 ${name}`,
      email: `m06-${name}@control-tower.test`,
      password,
      role: role === "administrator" ? "admin" : "user",
    },
  });
  if (role === "manager" || role === "department_head")
    await db.user.update({
      where: { id: made.user.id },
      data: { operationalRole: role },
    });
  const r = await AUTH(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-real-ip": `203.0.113.${ip++}`,
      },
      body: JSON.stringify({ email: made.user.email, password }),
    }),
  );
  expect(r.status).toBe(200);
  return {
    id: made.user.id,
    cookie: r.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
      .join("; "),
  };
}
const version = async (p: string) =>
  (await db.project.findUniqueOrThrow({ where: { id: p } })).version;
async function projectChange(p: string, input: object, who = manager) {
  return PROJECT_UPDATE(
    request({ version: await version(p), ...input }, who),
    ctx(p),
  );
}
async function fixture(owner = manager) {
  const r = await PROJECT(
    request({ name: "Assignment project", targetDate: "2026-12-31" }, owner),
  );
  expect(r.status).toBe(201);
  const p = (await r.json()).id as string;
  for (const u of [a, b])
    expect(
      (await projectChange(p, { action: "add_member", userId: u.id }, owner))
        .status,
    ).toBe(200);
  const t = await TASK(
    request({ version: await version(p), title: "Assignment task" }, owner),
    ctx(p),
  );
  expect(t.status).toBe(201);
  return { p, t: (await t.json()).id as string };
}
async function change(
  p: string,
  t: string,
  input: object,
  who = manager,
  v?: number,
) {
  return ASSIGN(
    request({ version: v ?? (await version(p)), ...input }, who),
    ctx(p, t),
  );
}
async function view(p: string, t: string, who = manager) {
  return DETAIL(request(undefined, who), ctx(p, t));
}
async function assign(p: string, t: string, assignee = a, reviewerId?: string) {
  return change(p, t, {
    action: "assign",
    assigneeId: assignee.id,
    ...(reviewerId ? { reviewerId } : {}),
  });
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  a = await identity("employee-a");
  b = await identity("employee-b");
  other = await identity("other-manager", "manager");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
afterAll(async () => {
  await db.$disconnect();
});
describe("assignment acknowledgement and ownership", () => {
  it("defaults unassigned ownership to Manager, assigns a member and defaults reviewer without starting work", async () => {
    const { p, t } = await fixture();
    expect((await (await view(p, t)).json()).task.actionOwner.id).toBe(
      manager.id,
    );
    expect((await assign(p, t)).status).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "open",
      assignmentStatus: "pending_acceptance",
      assigneeId: a.id,
      reviewerId: manager.id,
      assignedById: manager.id,
      acknowledgedAt: null,
    });
    expect(data.task.assignedAt).toBeTruthy();
    expect(data.task.actionOwner.id).toBe(a.id);
  });
  it("rejects missing, inactive and nonmember assignees and ineligible reviewer roles", async () => {
    const { p, t } = await fixture();
    expect(
      (await change(p, t, { action: "assign", assigneeId: "missing" })).status,
    ).toBe(409);
    expect((await assign(p, t, other)).status).toBe(409);
    const inactive = await identity("inactive");
    await projectChange(p, { action: "add_member", userId: inactive.id });
    await ACCOUNT(request({ action: "disable" }, admin), ctx(inactive.id));
    expect((await assign(p, t, inactive)).status).toBe(409);
    for (const user of [head, admin]) {
      await projectChange(p, { action: "add_member", userId: user.id });
      expect((await assign(p, t, user)).status).toBe(409);
      expect((await assign(p, t, a, user.id)).status).toBe(409);
    }
    expect((await assign(p, t, a, other.id)).status).toBe(409);
  });
  it("performs rejection, reassignment and acceptance with full original history and accountable/current-owner separation", async () => {
    const { p, t } = await fixture();
    await assign(p, t);
    expect(
      (
        await change(
          p,
          t,
          { action: "reject", reason: "Competing deadline" },
          a,
        )
      ).status,
    ).toBe(200);
    let data = await (await view(p, t)).json();
    expect(data.task.assigneeId).toBe(a.id);
    expect(data.task.actionOwner.id).toBe(manager.id);
    expect(data.task.rejectionReason).toBe("Competing deadline");
    expect((await assign(p, t, b)).status).toBe(200);
    expect((await change(p, t, { action: "accept" }, a)).status).toBe(403);
    expect((await change(p, t, { action: "accept" }, b)).status).toBe(200);
    data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "open",
      assignmentStatus: "accepted",
      assigneeId: b.id,
      rejectionReason: null,
    });
    expect(data.task.acknowledgedAt).toBeTruthy();
    expect(data.task.actionOwner.id).toBe(b.id);
    const rows = await db.adminActivity.findMany({
      where: { taskId: t },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((r) => r.action)).toEqual([
      "task_created",
      "task_assigned",
      "assignment_rejected",
      "task_reassigned",
      "assignment_accepted",
    ]);
    expect(rows[2].actorId).toBe(a.id);
    expect(rows[2].details).toMatchObject({
      previous: { assigneeId: a.id },
      next: { rejectionReason: "Competing deadline" },
    });
    expect(rows[3].details).toMatchObject({
      previous: { assignmentStatus: "rejected", assigneeId: a.id },
      next: { assignmentStatus: "pending_acceptance", assigneeId: b.id },
    });
  });
  it("requires a rejection reason and prevents duplicate/stale acknowledgements including reassignment back to the original employee", async () => {
    const { p, t } = await fixture();
    await assign(p, t);
    const old = await version(p);
    expect(
      (await change(p, t, { action: "reject", reason: " " }, a)).status,
    ).toBe(400);
    await assign(p, t, b);
    await assign(p, t, a);
    expect((await change(p, t, { action: "accept" }, a, old)).status).toBe(409);
    expect((await change(p, t, { action: "accept" }, a)).status).toBe(200);
    expect((await change(p, t, { action: "accept" }, a)).status).toBe(409);
  });
  it("prevents self-review, allows Manager self-assignment only with another eligible reviewer, and records reviewer changes", async () => {
    const { p, t } = await fixture();
    expect((await assign(p, t, manager)).status).toBe(409);
    expect((await assign(p, t, manager, a.id)).status).toBe(200);
    expect(
      (await change(p, t, { action: "reviewer", reviewerId: manager.id }))
        .status,
    ).toBe(409);
    expect(
      (await change(p, t, { action: "reviewer", reviewerId: b.id })).status,
    ).toBe(200);
    expect(
      await db.adminActivity.count({
        where: { taskId: t, action: "reviewer_changed" },
      }),
    ).toBe(1);
    expect((await change(p, t, { action: "accept" }, manager)).status).toBe(
      200,
    );
  });
  it("allows rejected assignments to return to Unassigned while preserving their sequence", async () => {
    const { p, t } = await fixture();
    await assign(p, t);
    expect((await change(p, t, { action: "return" })).status).toBe(409);
    await change(p, t, { action: "reject", reason: "Unavailable" }, a);
    expect((await change(p, t, { action: "return" })).status).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task.assignmentStatus).toBe("unassigned");
    expect(data.task.assigneeId).toBeNull();
    expect(data.task.actionOwner.id).toBe(manager.id);
  });
  it("keeps parent/subtask assignments independent and clears cancelled task responsibilities", async () => {
    const { p, t } = await fixture();
    const child = await TASK(
      request(
        { version: await version(p), parentTaskId: t, title: "Child" },
        manager,
      ),
      ctx(p),
    );
    const childId = (await child.json()).id;
    await assign(p, t, a);
    await assign(p, childId, b);
    expect((await (await view(p, childId)).json()).task.assigneeId).toBe(b.id);
    expect(
      (
        await TASK_UPDATE(
          request(
            { version: await version(p), action: "cancel", reason: "Removed" },
            manager,
          ),
          ctx(p, childId),
        )
      ).status,
    ).toBe(200);
    const data = await (await view(p, childId)).json();
    expect(data.task.assignmentStatus).toBe("unassigned");
    expect(data.task.actionOwner).toBeNull();
    expect((await change(p, childId, { action: "accept" }, b)).status).toBe(
      409,
    );
    expect((await (await view(p, t)).json()).task.assigneeId).toBe(a.id);
  });
  it("enforces project/role/origin boundaries through direct requests", async () => {
    const { p, t } = await fixture();
    expect((await ASSIGN(request({}), ctx(p, t))).status).toBe(401);
    for (const user of [other, admin])
      expect((await assign(p, t, user)).status).toBe(409); // ineligible candidates, not actors
    for (const who of [a, head])
      expect(
        (await change(p, t, { action: "assign", assigneeId: a.id }, who))
          .status,
      ).toBe(403);
    for (const who of [other, admin])
      expect(
        (await change(p, t, { action: "assign", assigneeId: a.id }, who))
          .status,
      ).toBe(404);
    await assign(p, t);
    expect((await change(p, t, { action: "accept" }, b)).status).toBe(403);
    const req = request({ action: "accept", version: await version(p) }, a);
    req.headers.set("origin", "https://untrusted.test");
    expect((await ASSIGN(req, ctx(p, t))).status).toBe(403);
  });
  it("blocks membership removal and normal deactivation or ineligible role changes until responsibilities are resolved", async () => {
    const { p, t } = await fixture();
    await assign(p, t, a, b.id);
    for (const user of [a, b]) {
      expect(
        (await projectChange(p, { action: "remove_member", userId: user.id }))
          .status,
      ).toBe(409);
      expect(
        (await ACCOUNT(request({ action: "disable" }, admin), ctx(user.id)))
          .status,
      ).toBe(409);
      expect(
        (await ROLE(request({ role: "department_head" }, admin), ctx(user.id)))
          .status,
      ).toBe(409);
    }
    await change(p, t, { action: "reject", reason: "Unavailable" }, a);
    await change(p, t, { action: "return" });
    expect(
      (await projectChange(p, { action: "remove_member", userId: a.id }))
        .status,
    ).toBe(200);
    expect((await view(p, t, a)).status).toBe(404);
  });
  it("emergency-disables an assignee or reviewer, revokes existing sessions and routes affected work to Manager", async () => {
    for (const role of ["assignee", "reviewer"]) {
      const user = await identity(`emergency-${role}`);
      const { p, t } = await fixture();
      await projectChange(p, { action: "add_member", userId: user.id });
      await assign(
        p,
        t,
        role === "assignee" ? user : a,
        role === "reviewer" ? user.id : undefined,
      );
      expect(
        (
          await ACCOUNT(
            request(
              { action: "emergency-disable", reason: "Security incident" },
              admin,
            ),
            ctx(user.id),
          )
        ).status,
      ).toBe(200);
      expect((await view(p, t, user)).status).toBe(401);
      const data = await (await view(p, t)).json();
      expect(data.task.assignmentStatus).toBe("unassigned");
      expect(data.task.actionOwner.id).toBe(manager.id);
      const event = await db.adminActivity.findFirstOrThrow({
        where: { taskId: t, action: "assignment_returned" },
      });
      expect(event.actorId).toBe(admin.id);
      expect(event.details).toMatchObject({
        reason: "Security incident",
        emergency: true,
      });
    }
  });
  it("emergency transfer preserves an eligible Manager and prevents last-admin/self disabling", async () => {
    const owner = await identity("emergency-manager", "manager");
    const { p, t } = await fixture(owner);
    await change(p, t, { action: "assign", assigneeId: a.id }, owner);
    expect(
      (
        await ACCOUNT(
          request(
            { action: "emergency-disable", reason: "No replacement" },
            admin,
          ),
          ctx(owner.id),
        )
      ).status,
    ).toBe(409);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: owner.id } })).banned,
    ).toBe(false);
    expect((await (await view(p, t, owner)).json()).task.assignmentStatus).toBe(
      "pending_acceptance",
    );
    expect(
      (
        await ACCOUNT(
          request(
            {
              action: "emergency-disable",
              reason: "Security incident",
              replacementManagerId: other.id,
            },
            admin,
          ),
          ctx(owner.id),
        )
      ).status,
    ).toBe(200);
    const project = await db.project.findUniqueOrThrow({
      where: { id: p },
      include: { manager: true },
    });
    expect(project.managerId).toBe(other.id);
    expect(project.manager.banned).toBe(false);
    expect((await (await view(p, t, other)).json()).task.actionOwner.id).toBe(
      other.id,
    );
    expect(
      (
        await ACCOUNT(
          request(
            { action: "emergency-disable", reason: "Unsafe self-disable" },
            admin,
          ),
          ctx(admin.id),
        )
      ).status,
    ).toBe(409);
  });
  it("rejects concurrent acknowledgements/reassignments using the shared revision", async () => {
    const { p, t } = await fixture();
    await assign(p, t);
    const v = await version(p);
    let result = await Promise.all([
      change(p, t, { action: "accept" }, a, v),
      change(p, t, { action: "assign", assigneeId: b.id }, manager, v),
    ]);
    expect([
      [200, 409],
      [403, 200],
      [409, 200],
    ]).toContainEqual(result.map((r) => r.status));
    const { p: p2, t: t2 } = await fixture();
    const v2 = await version(p2);
    result = await Promise.all([
      change(p2, t2, { action: "assign", assigneeId: a.id }, manager, v2),
      change(p2, t2, { action: "assign", assigneeId: b.id }, manager, v2),
    ]);
    expect(result.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("My Work returns only the current user's pending assignments with current membership", async () => {
    const { p, t } = await fixture();
    await assign(p, t, a);
    const rows = await (await MY_WORK(request(undefined, a))).json();
    expect(rows.tasks.some((r: { id: string }) => r.id === t)).toBe(true);
    expect(
      (await (await MY_WORK(request(undefined, b))).json()).tasks.some(
        (r: { id: string }) => r.id === t,
      ),
    ).toBe(false);
    await change(p, t, { action: "accept" }, a);
    expect(
      (await (await MY_WORK(request(undefined, a))).json()).tasks.some(
        (r: { id: string }) => r.id === t,
      ),
    ).toBe(false);
    expect((await MY_WORK(request())).status).toBe(401);
  });
});

import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createAuth } from "../../src/lib/auth-config";
import * as clock from "../../src/lib/work-clock";
import * as sessions from "../../src/lib/work-session-control";
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: undefined as unknown,
}));
vi.mock("@/lib/db", () => ({ getDatabase: () => state.db }));
vi.mock("@/lib/auth", () => ({ getAuth: () => state.auth }));
import { POST as AUTH } from "../../src/app/api/auth/[...all]/route";
import { POST as PROJECT } from "../../src/app/api/projects/route";
import { POST as PROJECT_CHANGE } from "../../src/app/api/projects/[id]/route";
import { POST as TASK } from "../../src/app/api/projects/[id]/tasks/route";
import {
  GET as DETAIL,
  POST as TASK_CHANGE,
} from "../../src/app/api/projects/[id]/tasks/[taskId]/route";
import { POST as ASSIGN } from "../../src/app/api/projects/[id]/tasks/[taskId]/assignment/route";
import { POST as LIFE } from "../../src/app/api/projects/[id]/tasks/[taskId]/lifecycle/route";
import { POST as TIMER } from "../../src/app/api/projects/[id]/tasks/[taskId]/work-sessions/route";
import { POST as BLOCK } from "../../src/app/api/projects/[id]/tasks/[taskId]/blockers/route";
import { GET as MY_WORK } from "../../src/app/api/my-work/route";
import { POST as ACCOUNT } from "../../src/app/api/users/[id]/route";
import { POST as ROLE } from "../../src/app/api/users/[id]/role/route";
const origin = process.env.BETTER_AUTH_URL!;
if (
  !new URL(process.env.DATABASE_URL!).pathname.startsWith("/ihcl_ss_m02_test_")
)
  throw new Error("Use the isolated runner.");
const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  }),
  auth = createAuth(db),
  password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let manager: Identity,
  a: Identity,
  b: Identity,
  other: Identity,
  head: Identity,
  admin: Identity,
  sequence = 0,
  ip = 0;
let now = new Date("2026-10-30T13:00:00Z");
function request(body?: unknown, who?: Identity) {
  return new Request(`${origin}/api/my-work`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: who?.cookie ?? "",
      "x-real-ip": `192.0.${Math.floor(ip / 250)}.${(++ip % 250) + 1}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const ctx = (id: string, taskId = "") => ({
  params: Promise.resolve({ id, taskId }),
});
async function identity(name: string, role = "employee"): Promise<Identity> {
  const made = await auth.api.createUser({
    body: {
      name: `M09 ${name}`,
      email: `m09-${name}@control-tower.test`,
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
        "x-real-ip": `203.0.113.${(++ip % 250) + 1}`,
      },
      body: JSON.stringify({ email: made.user.email, password }),
    }),
  );
  expect(r.status).toBe(200);
  return {
    id: made.user.id,
    cookie: r.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; "),
  };
}
const version = async (p: string) =>
  (await db.project.findUniqueOrThrow({ where: { id: p } })).version;
const project = async (p: string, input: object, who = manager) =>
  PROJECT_CHANGE(request({ version: await version(p), ...input }, who), ctx(p));
const assign = async (p: string, t: string, input: object, who = manager) =>
  ASSIGN(request({ version: await version(p), ...input }, who), ctx(p, t));
const life = async (p: string, t: string, input: object, who = a) =>
  LIFE(request({ version: await version(p), ...input }, who), ctx(p, t));
const block = async (p: string, t: string, input: object, who = a) =>
  BLOCK(request({ version: await version(p), ...input }, who), ctx(p, t));
const detail = async (p: string, t: string, who = a) =>
  (await DETAIL(request(undefined, who), ctx(p, t))).json();
const start = async (p: string, t: string) =>
  TIMER(
    request(
      {
        action: "start",
        projectVersion: await version(p),
        requestId: randomUUID(),
      },
      a,
    ),
    ctx(p, t),
  );
async function fixture() {
  const r = await PROJECT(
    request({ name: "Blocker project", targetDate: "2026-12-31" }, manager),
  );
  expect(r.status).toBe(201);
  const p = (await r.json()).id as string;
  for (const u of [a, b])
    expect(
      (await project(p, { action: "add_member", userId: u.id })).status,
    ).toBe(200);
  const made = await TASK(
    request({ version: await version(p), title: "Dependency work" }, manager),
    ctx(p),
  );
  expect(made.status).toBe(201);
  const t = (await made.json()).id as string;
  expect(
    (await assign(p, t, { action: "assign", assigneeId: a.id })).status,
  ).toBe(200);
  expect((await assign(p, t, { action: "accept" }, a)).status).toBe(200);
  expect((await life(p, t, { action: "start" })).status).toBe(200);
  return { p, t };
}
async function report(p: string, t: string, who = a, resolverId = b.id) {
  const r = await block(
    p,
    t,
    {
      action: "report",
      type: "information",
      reason: "Need approved drawing",
      resolverId,
    },
    who,
  );
  expect(r.status).toBe(200);
  return (await r.json()).id as string;
}
async function disable(user: Identity, extra = {}) {
  return ACCOUNT(
    request(
      {
        action: "emergency-disable",
        reason: "Security access removal",
        ...extra,
      },
      admin,
    ),
    ctx(user.id),
  );
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  other = await identity("other", "manager");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
beforeEach(async () => {
  a = await identity(`a-${++sequence}`);
  b = await identity(`b-${sequence}`);
  now = new Date("2026-10-30T13:00:00Z");
  vi.spyOn(clock, "workClock").mockImplementation(async () => new Date(now));
});
afterEach(async () => {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
    await sessions.stopWorkSessions(
      tx,
      manager.id,
      {},
      "Disposable test cleanup",
    );
  });
  vi.restoreAllMocks();
});
afterAll(async () => {
  await db.$disconnect();
});
describe("blockers and responsibility transfers", () => {
  it("reports, atomically stops elapsed time, exposes accurate ownership and resolves without restarting", async () => {
    const { p, t } = await fixture();
    const s = await start(p, t);
    expect(s.status).toBe(200);
    const sid = (await s.json()).id;
    now = new Date(now.getTime() + 12500);
    const id = await report(p, t);
    const view = await detail(p, t);
    expect(view.task.actionOwner.id).toBe(b.id);
    expect(view.task.assigneeId).toBe(a.id);
    expect(view.task.reviewerId).toBe(manager.id);
    expect(view.task.status).toBe("in_progress");
    expect(view.time.canStart).toBe(false);
    expect(view.task.blocker.resolver).toEqual({
      id: b.id,
      name: `M09 b-${sequence}`,
    });
    expect(JSON.stringify(view.task.blocker)).not.toContain(
      "projectMemberships",
    );
    const stopped = await db.workSession.findUniqueOrThrow({
      where: { id: sid },
    });
    expect(stopped.state).toBe("stopped");
    expect(stopped.recordedMilliseconds).toBe(12500n);
    expect(stopped.stopReason).toContain("Blocker");
    expect((await start(p, t)).status).toBe(409);
    expect(
      (
        await life(p, t, {
          action: "submit",
          note: "Ready",
          deliverableUrl: null,
        })
      ).status,
    ).toBe(409);
    const mine = await (await MY_WORK(request(undefined, b))).json();
    expect(
      mine.blockerGroups[0].tasks.map((x: { id: string }) => x.id),
    ).toContain(t);
    const waiting = await (await MY_WORK(request(undefined, a))).json();
    expect(
      waiting.blockerGroups[1].tasks.map((x: { id: string }) => x.id),
    ).toContain(t);
    now = new Date(now.getTime() + 10000);
    expect(
      (
        await block(
          p,
          t,
          { action: "resolve", blockerId: id, note: "Drawing supplied" },
          b,
        )
      ).status,
    ).toBe(200);
    const resolved = await detail(p, t);
    expect(resolved.task.actionOwner.id).toBe(a.id);
    expect(resolved.task.blocker).toBeNull();
    expect(resolved.task.status).toBe("in_progress");
    expect(resolved.time.active).toBeNull();
    expect(await db.workSession.count({ where: { taskId: t } })).toBe(1);
    expect((await start(p, t)).status).toBe(200);
    const history = await db.adminActivity.findMany({ where: { taskId: t } });
    expect(history.map((h) => h.action)).toEqual(
      expect.arrayContaining([
        "blocker_reported",
        "work_session_auto_stopped",
        "blocker_resolved",
      ]),
    );
    expect(await db.taskBlocker.findUnique({ where: { id } })).toMatchObject({
      reportedById: a.id,
      resolvedById: b.id,
      resolutionNote: "Drawing supplied",
      status: "resolved",
    });
  });
  it("validates reasons, visibility, active role eligibility, self-resolution selection and strict payloads", async () => {
    const { p, t } = await fixture();
    for (const patch of [
      { reason: " " },
      { type: "unknown" },
      { actorId: manager.id },
    ])
      expect(
        (
          await block(p, t, {
            action: "report",
            type: "other",
            reason: "Need input",
            resolverId: b.id,
            ...patch,
          })
        ).status,
      ).toBe(400);
    for (const resolverId of [a.id, other.id, head.id, admin.id, "missing"])
      expect(
        (
          await block(p, t, {
            action: "report",
            type: "other",
            reason: "Need input",
            resolverId,
          })
        ).status,
      ).toBe(409);
    await project(p, { action: "add_member", userId: head.id });
    await project(p, { action: "add_member", userId: admin.id });
    for (const resolverId of [head.id, admin.id])
      expect(
        (
          await block(p, t, {
            action: "report",
            type: "other",
            reason: "Need input",
            resolverId,
          })
        ).status,
      ).toBe(409);
    expect((await disable(b)).status).toBe(200);
    expect(
      (
        await block(p, t, {
          action: "report",
          type: "other",
          reason: "Need input",
          resolverId: b.id,
        })
      ).status,
    ).toBe(409);
  });
  it("enforces direct-request authorization and existing-session revocation", async () => {
    const { p, t } = await fixture();
    const command = {
      action: "report",
      type: "other",
      reason: "Input",
      resolverId: b.id,
    };
    expect((await block(p, t, command, other)).status).toBe(404);
    expect((await block(p, t, command, head)).status).toBe(403);
    expect((await block(p, t, command, admin)).status).toBe(404);
    expect((await block(p, t, command, b)).status).toBe(403);
    expect(
      (
        await BLOCK(
          request({ version: await version(p), ...command }),
          ctx(p, t),
        )
      ).status,
    ).toBe(401);
    const id = await report(p, t);
    expect(
      (await block(p, t, { action: "resolve", blockerId: id, note: "Done" }, a))
        .status,
    ).toBe(403);
    expect(
      (
        await block(
          p,
          t,
          { action: "resolve", blockerId: id, note: "Done" },
          head,
        )
      ).status,
    ).toBe(403);
    expect((await DETAIL(request(undefined, other), ctx(p, t))).status).toBe(
      404,
    );
    expect((await disable(b)).status).toBe(200);
    expect(
      (await block(p, t, { action: "resolve", blockerId: id, note: "Done" }, b))
        .status,
    ).toBe(401);
    const view = await detail(p, t);
    expect(view.task.actionOwner.id).toBe(manager.id);
    expect(view.task.blocker.resolverId).toBe(b.id);
    expect(view.task.blocker.resolverEligible).toBe(false);
    const queue = await (await MY_WORK(request(undefined, manager))).json();
    expect(
      queue.blockerGroups[0].tasks.map((x: { id: string }) => x.id),
    ).toContain(t);
    expect(
      (await ACCOUNT(request({ action: "reactivate" }, admin), ctx(b.id)))
        .status,
    ).toBe(200);
    expect((await detail(p, t)).task.actionOwner.id).toBe(manager.id);
  });
  it("rejects routine resolver removal, disabling and role loss, with a defensive fallback if membership is externally revoked", async () => {
    const { p, t } = await fixture();
    const id = await report(p, t);
    expect(
      (await project(p, { action: "remove_member", userId: b.id })).status,
    ).toBe(409);
    expect(
      (await ACCOUNT(request({ action: "disable" }, admin), ctx(b.id))).status,
    ).toBe(409);
    expect(
      (await ROLE(request({ role: "department_head" }, admin), ctx(b.id)))
        .status,
    ).toBe(409);
    // Simulates an out-of-band membership revocation; no stale cookie may retain access.
    await db.projectMembership.update({
      where: { projectId_userId: { projectId: p, userId: b.id } },
      data: { removedAt: new Date() },
    });
    expect((await DETAIL(request(undefined, b), ctx(p, t))).status).toBe(404);
    expect(
      (await block(p, t, { action: "resolve", blockerId: id, note: "Done" }, b))
        .status,
    ).toBe(404);
    expect((await detail(p, t)).task.actionOwner.id).toBe(manager.id);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "reassign",
            blockerId: id,
            resolverId: manager.id,
            reason: "Resolver departed",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    expect(
      (await project(p, { action: "remove_member", userId: b.id })).status,
    ).toBe(404);
  });
  it("records manager reporting, reasoned overrides and resolver changes; denies stale former resolver decisions", async () => {
    const { p, t } = await fixture();
    const id = await report(p, t, manager);
    const old = await version(p);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "reassign",
            blockerId: id,
            resolverId: manager.id,
            reason: "Covering absence",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    expect(
      (await block(p, t, { action: "resolve", blockerId: id, note: "Done" }, b))
        .status,
    ).toBe(403);
    expect(
      (
        await BLOCK(
          request(
            { action: "resolve", version: old, blockerId: id, note: "Done" },
            manager,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "reassign",
            blockerId: id,
            resolverId: b.id,
            reason: "Available again",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await block(
          p,
          t,
          { action: "resolve", blockerId: id, note: "Manager supplied input" },
          manager,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "resolve",
            blockerId: id,
            note: "Manager supplied input",
            overrideReason: "Resolver on leave",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    expect(
      (await detail(p, t)).history.find(
        (h: { action: string }) => h.action === "blocker_resolved",
      ).details.managerOverride,
    ).toBe(true);
  });
  it("stops a paused timer without counting paused time and leaves another task timer untouched", async () => {
    const { p, t } = await fixture();
    const s = await start(p, t);
    const sid = (await s.json()).id;
    now = new Date(now.getTime() + 5000);
    expect(
      (
        await TIMER(
          request({ action: "pause", sessionId: sid, version: 1 }, a),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    now = new Date(now.getTime() + 90000);
    const id = await report(p, t);
    expect(
      await db.workSession.findUnique({ where: { id: sid } }),
    ).toMatchObject({ state: "stopped", recordedMilliseconds: 5000n });
    expect(
      (
        await TIMER(
          request({ action: "resume", sessionId: sid, version: 2 }, a),
          ctx(p, t),
        )
      ).status,
    ).toBe(409);
    const second = await fixture();
    expect((await start(second.p, second.t)).status).toBe(200);
    expect(
      (
        await block(
          p,
          t,
          { action: "resolve", blockerId: id, note: "Now supplied" },
          b,
        )
      ).status,
    ).toBe(200);
    await report(p, t);
    expect(
      await db.workSession.count({
        where: { taskId: second.t, state: "running" },
      }),
    ).toBe(1);
  });
  it("prevents duplicate open blockers in SQL and concurrent reports; duplicate resolution cannot succeed", async () => {
    const { p, t } = await fixture();
    const v = await version(p);
    const command = {
      action: "report",
      version: v,
      type: "other",
      reason: "Dependency",
      resolverId: b.id,
    };
    const results = await Promise.all([
      BLOCK(request(command, a), ctx(p, t)),
      BLOCK(request(command, manager), ctx(p, t)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const open = await db.taskBlocker.findFirstOrThrow({
      where: { taskId: t, status: "open" },
    });
    await expect(
      db.taskBlocker.create({
        data: {
          taskId: t,
          type: "other",
          reason: "Second",
          resolverId: b.id,
          reportedById: a.id,
        },
      }),
    ).rejects.toThrow();
    const rv = await version(p);
    const resolve = {
      action: "resolve",
      version: rv,
      blockerId: open.id,
      note: "Done",
    };
    const decisions = await Promise.all([
      BLOCK(request(resolve, b), ctx(p, t)),
      BLOCK(request(resolve, b), ctx(p, t)),
    ]);
    expect(decisions.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.adminActivity.count({
        where: { taskId: t, action: "blocker_resolved" },
      }),
    ).toBe(1);
    await report(p, t);
    expect(await db.taskBlocker.count({ where: { taskId: t } })).toBe(2);
  });
  it("serializes report versus submission and timer start", async () => {
    const { p, t } = await fixture();
    const v = await version(p);
    const results = await Promise.all([
      BLOCK(
        request(
          {
            action: "report",
            version: v,
            type: "other",
            reason: "Input",
            resolverId: b.id,
          },
          a,
        ),
        ctx(p, t),
      ),
      LIFE(
        request(
          { action: "submit", version: v, note: "Ready", deliverableUrl: null },
          a,
        ),
        ctx(p, t),
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const task = await db.task.findUniqueOrThrow({ where: { id: t } });
    expect(
      await db.taskBlocker.count({ where: { taskId: t, status: "open" } }),
    ).toBe(task.status === "in_progress" ? 1 : 0);
    const second = await fixture();
    const v2 = await version(second.p);
    await Promise.all([
      BLOCK(
        request(
          {
            action: "report",
            version: v2,
            type: "other",
            reason: "Input",
            resolverId: b.id,
          },
          a,
        ),
        ctx(second.p, second.t),
      ),
      TIMER(
        request(
          { action: "start", projectVersion: v2, requestId: randomUUID() },
          a,
        ),
        ctx(second.p, second.t),
      ),
    ]);
    expect(
      await db.taskBlocker.count({
        where: { taskId: second.t, status: "open" },
      }),
    ).toBe(1);
    expect(
      await db.workSession.count({
        where: { taskId: second.t, state: { in: ["running", "paused"] } },
      }),
    ).toBe(0);
  });
  it("rolls blocker, timer closure, ownership and history back together on a failure", async () => {
    const { p, t } = await fixture();
    await start(p, t);
    const v = await version(p);
    const original = sessions.stopWorkSessions;
    const spy = vi
      .spyOn(sessions, "stopWorkSessions")
      .mockImplementationOnce(async (...args) => {
        await original(...args);
        throw new Error("Injected rollback check");
      });
    const result = await block(p, t, {
      action: "report",
      type: "other",
      reason: "Input",
      resolverId: b.id,
    });
    expect(result.status).toBe(503);
    spy.mockRestore();
    expect(await db.taskBlocker.count({ where: { taskId: t } })).toBe(0);
    expect(
      await db.workSession.count({ where: { taskId: t, state: "running" } }),
    ).toBe(1);
    expect(await version(p)).toBe(v);
    expect(
      await db.adminActivity.count({
        where: {
          taskId: t,
          action: { in: ["blocker_reported", "work_session_auto_stopped"] },
        },
      }),
    ).toBe(0);
    expect((await detail(p, t)).task.actionOwner.id).toBe(a.id);
  });
  it("blocks cancellation and reassignment until explicit resolution, retaining historical parent/child independence", async () => {
    const { p, t } = await fixture();
    const id = await report(p, t);
    expect(
      (
        await assign(p, t, {
          action: "assign",
          assigneeId: b.id,
          reason: "Transfer",
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await TASK_CHANGE(
          request(
            { action: "cancel", version: await version(p), reason: "Stop" },
            manager,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(409);
    const sub = await TASK(
      request(
        {
          version: await version(p),
          title: "Independent child",
          parentTaskId: t,
        },
        manager,
      ),
      ctx(p),
    );
    expect(sub.status).toBe(201);
    const child = (await sub.json()).id;
    expect((await detail(p, child)).task.blocker).toBeNull();
    expect(
      (
        await block(
          p,
          t,
          {
            action: "resolve",
            blockerId: id,
            note: "Dependency closed before handover",
            overrideReason: "Change of scope",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await assign(p, t, {
          action: "assign",
          assigneeId: b.id,
          reason: "Transfer",
        })
      ).status,
    ).toBe(200);
    expect((await detail(p, t, b)).blockers[0].reportedById).toBe(a.id);
  });
  it("keeps an emergency-disabled assignee's unresolved dependency with the Manager until explicitly closed", async () => {
    const { p, t } = await fixture();
    const id = await report(p, t);
    expect((await disable(a)).status).toBe(200);
    const view = await detail(p, t, manager);
    expect(view.task.status).toBe("open");
    expect(view.task.assigneeId).toBeNull();
    expect(view.task.actionOwner.id).toBe(manager.id);
    expect(view.task.blocker.id).toBe(id);
    expect(
      (await block(p, t, { action: "resolve", blockerId: id, note: "Done" }, b))
        .status,
    ).toBe(409);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "resolve",
            blockerId: id,
            note: "Dependency closed for withdrawn assignment; reassess before starting",
            overrideReason: "Assignee disabled",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    expect((await detail(p, t, manager)).task.actionOwner.id).toBe(manager.id);
  });
  it("preserves reviewer-resolution priority and transfers fallback to the incoming Manager", async () => {
    const localManager = await identity(`local-manager-${sequence}`, "manager");
    const { p, t } = await fixture();
    const id = await report(p, t);
    await disable(b);
    expect(
      (
        await project(
          p,
          { action: "transfer", managerId: localManager.id },
          head,
        )
      ).status,
    ).toBe(200);
    expect((await detail(p, t)).task.actionOwner.id).toBe(localManager.id);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "reassign",
            blockerId: id,
            resolverId: localManager.id,
            reason: "Cover",
          },
          manager,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await block(
          p,
          t,
          {
            action: "resolve",
            blockerId: id,
            note: "Input supplied",
            overrideReason: "Cover",
          },
          localManager,
        )
      ).status,
    ).toBe(200);
    // Replace the old named reviewer before disabling it; assignment stays accepted.
    expect(
      (
        await assign(
          p,
          t,
          { action: "reviewer", reviewerId: localManager.id },
          localManager,
        )
      ).status,
    ).toBe(200);
    const id2 = await report(p, t, a, manager.id);
    expect(
      (await disable(localManager, { replacementManagerId: other.id })).status,
    ).toBe(200);
    const view = await detail(p, t);
    expect(view.task.reviewerId).toBeNull();
    expect(view.task.assigneeId).toBe(a.id);
    expect(view.task.actionOwner.id).toBe(other.id);
    expect(
      (
        await block(
          p,
          t,
          { action: "resolve", blockerId: id2, note: "Done" },
          manager,
        )
      ).status,
    ).toBe(409);
  });
  it("preserves blockers on hold, permits resolution, and retains project and milestone closure guards", async () => {
    const { p, t } = await fixture();
    const milestoneFields = {
      name: "Required checkpoint",
      targetDate: "2026-12-31",
      status: "in_progress",
      required: true,
    };
    expect(
      (await project(p, { action: "milestone", milestone: milestoneFields }))
        .status,
    ).toBe(200);
    const milestone = await db.milestone.findFirstOrThrow({
      where: { projectId: p },
    });
    expect(
      (
        await TASK_CHANGE(
          request(
            {
              action: "edit",
              version: await version(p),
              title: "Dependency work",
              milestoneId: milestone.id,
            },
            manager,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    const id = await report(p, t);
    for (const status of ["completed", "cancelled"])
      expect(
        (
          await project(p, {
            action: "milestone",
            milestoneId: milestone.id,
            milestone: {
              ...milestoneFields,
              status,
              cancellationReason:
                status === "cancelled" ? "Stop checkpoint" : null,
            },
          })
        ).status,
      ).toBe(409);
    expect(
      (await project(p, { action: "status", status: "completed" })).status,
    ).toBe(409);
    expect(
      (await project(p, { action: "status", status: "cancelled" })).status,
    ).toBe(409);
    expect(
      (await project(p, { action: "status", status: "on_hold" })).status,
    ).toBe(200);
    expect((await start(p, t)).status).toBe(409);
    expect(
      (
        await block(
          p,
          t,
          { action: "resolve", blockerId: id, note: "Input ready for later" },
          b,
        )
      ).status,
    ).toBe(200);
    expect((await start(p, t)).status).toBe(409);
    expect(
      (
        await block(p, t, {
          action: "report",
          type: "other",
          reason: "Wait",
          resolverId: b.id,
        })
      ).status,
    ).toBe(409);
  });
  it("rejects competing resolver changes and preserves the winning actor and history", async () => {
    const { p, t } = await fixture();
    const id = await report(p, t);
    const v = await version(p);
    const results = await Promise.all([
      BLOCK(
        request(
          {
            action: "resolve",
            blockerId: id,
            version: v,
            note: "Input supplied",
          },
          b,
        ),
        ctx(p, t),
      ),
      BLOCK(
        request(
          {
            action: "reassign",
            blockerId: id,
            version: v,
            resolverId: manager.id,
            reason: "Manager handling input",
          },
          manager,
        ),
        ctx(p, t),
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const row = await db.taskBlocker.findUniqueOrThrow({ where: { id } });
    expect(
      await db.adminActivity.count({
        where: {
          taskId: t,
          action: { in: ["blocker_resolved", "blocker_resolver_changed"] },
        },
      }),
    ).toBe(1);
    if (row.status === "resolved") expect(row.resolvedById).toBe(b.id);
    else expect(row.resolverId).toBe(manager.id);
    const forged = request(
      {
        action: "report",
        version: await version(p),
        type: "other",
        reason: "Input",
        resolverId: b.id,
      },
      a,
    );
    forged.headers.set("origin", "https://untrusted.invalid");
    expect((await BLOCK(forged, ctx(p, t))).status).toBe(403);
  });
});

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
import {
  GET as LIST,
  POST as CREATE,
} from "../../src/app/api/projects/[id]/tasks/route";
import {
  GET as DETAIL,
  POST as UPDATE,
} from "../../src/app/api/projects/[id]/tasks/[taskId]/route";
import { POST as ACCOUNT } from "../../src/app/api/users/[id]/route";
const origin = process.env.BETTER_AUTH_URL!;
if (
  !new URL(process.env.DATABASE_URL!).pathname.startsWith("/ihcl_ss_m02_test_")
)
  throw new Error("Use the isolated PostgreSQL runner.");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const auth = createAuth(db),
  password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let manager: Identity,
  other: Identity,
  employee: Identity,
  head: Identity,
  admin: Identity;
let ip = 1;
function request(body?: unknown, cookie = "", query = "") {
  return new Request(`${origin}/api/projects${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie,
      "x-real-ip": `192.0.2.${ip++}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const context = (id: string, taskId?: string) => ({
  params: Promise.resolve({ id, taskId: taskId! }),
});
async function identity(name: string, role = "employee"): Promise<Identity> {
  const result = await auth.api.createUser({
    body: {
      name: `M05 ${name}`,
      email: `m05-${name}@control-tower.test`,
      password,
      role: role === "administrator" ? "admin" : "user",
    },
  });
  if (role === "manager" || role === "department_head")
    await db.user.update({
      where: { id: result.user.id },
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
      body: JSON.stringify({ email: result.user.email, password }),
    }),
  );
  expect(signed.status).toBe(200);
  return {
    id: result.user.id,
    cookie: signed.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  };
}
const version = async (id: string) =>
  (await db.project.findUniqueOrThrow({ where: { id } })).version;
async function project() {
  const response = await PROJECT(
    request(
      { name: "Task delivery", targetDate: "2026-12-31" },
      manager.cookie,
    ),
  );
  expect(response.status).toBe(201);
  return (await response.json()).id as string;
}
async function projectChange(
  id: string,
  body: object,
  who = manager,
  v?: number,
) {
  return PROJECT_UPDATE(
    request({ version: v ?? (await version(id)), ...body }, who.cookie),
    context(id),
  );
}
async function milestone(id: string, extra = {}) {
  const response = await projectChange(id, {
    action: "milestone",
    milestone: { name: "Task checkpoint", targetDate: "2026-12-01", ...extra },
  });
  expect(response.status).toBe(200);
  return (
    await db.milestone.findFirstOrThrow({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
    })
  ).id;
}
async function create(id: string, extra = {}, who = manager, v?: number) {
  return CREATE(
    request(
      {
        version: v ?? (await version(id)),
        title: "Prepare delivery brief",
        ...extra,
      },
      who.cookie,
    ),
    context(id),
  );
}
async function task(id: string, extra = {}) {
  const response = await create(id, extra);
  expect(response.status).toBe(201);
  return (await response.json()).id as string;
}
async function change(
  id: string,
  taskId: string,
  body: object,
  who = manager,
  v?: number,
) {
  return UPDATE(
    request({ version: v ?? (await version(id)), ...body }, who.cookie),
    context(id, taskId),
  );
}
const detail = (id: string, taskId: string, who = manager) =>
  DETAIL(request(undefined, who.cookie), context(id, taskId));
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  other = await identity("other", "manager");
  employee = await identity("employee");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
afterAll(async () => {
  await db.$disconnect();
});
describe("real task and subtask workflow", () => {
  it("creates and edits real task fields with attributed history and no duplicate no-op event", async () => {
    const p = await project(),
      m = await milestone(p),
      id = await task(p, {
        milestoneId: m,
        dueDate: "2026-11-10",
        estimatedHours: 2.75,
        priority: "high",
      });
    const row = await db.task.findUniqueOrThrow({ where: { id } });
    expect(row.creatorId).toBe(manager.id);
    expect(row.estimatedHours?.toString()).toBe("2.75");
    expect(row.dueDate?.toISOString()).toBe("2026-11-10T00:00:00.000Z");
    const input = {
      action: "edit",
      title: "Updated brief",
      description: "Delivery criteria",
      priority: "critical",
      dueDate: "2026-11-12",
      estimatedHours: 3.5,
      milestoneId: null,
    };
    expect((await change(p, id, input)).status).toBe(200);
    expect((await change(p, id, input)).status).toBe(200);
    const events = await db.adminActivity.findMany({
      where: { taskId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((e) => e.action)).toEqual([
      "task_created",
      "task_updated",
    ]);
    expect(events.every((e) => e.actorId === manager.id)).toBe(true);
    expect(events[1].details).toMatchObject({
      previous: {
        priority: "high",
        dueDate: "2026-11-10",
        estimatedHours: "2.75",
        milestoneId: m,
      },
      next: {
        priority: "critical",
        dueDate: "2026-11-12",
        estimatedHours: "3.5",
        milestoneId: null,
      },
    });
  });
  it("creates exactly one level of subtasks with initial milestone inheritance and independent editing", async () => {
    const p = await project(),
      m = await milestone(p),
      parent = await task(p, { milestoneId: m }),
      child = await task(p, { parentTaskId: parent, title: "Evidence" });
    expect(
      (await db.task.findUniqueOrThrow({ where: { id: child } })).milestoneId,
    ).toBe(m);
    expect((await create(p, { parentTaskId: child })).status).toBe(409);
    expect(
      (
        await change(p, child, {
          action: "edit",
          title: "Evidence revised",
          milestoneId: null,
        })
      ).status,
    ).toBe(200);
    expect(
      (await db.task.findUniqueOrThrow({ where: { id: child } })).milestoneId,
    ).toBeNull();
    const view = await (await detail(p, parent)).json();
    expect(view.task.subtasks[0].id).toBe(child);
    expect(
      await db.adminActivity.count({
        where: { taskId: child, action: "subtask_created" },
      }),
    ).toBe(1);
  });
  it("rejects cross-project parent/milestone links and enforces the same integrity in SQL", async () => {
    const p = await project(),
      otherProject = await project(),
      m = await milestone(otherProject),
      parent = await task(otherProject);
    expect((await create(p, { milestoneId: m })).status).toBe(400);
    expect((await create(p, { parentTaskId: parent })).status).toBe(400);
    await expect(
      db.task.create({
        data: {
          projectId: p,
          milestoneId: m,
          title: "Foreign milestone",
          creatorId: manager.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.task.create({
        data: {
          projectId: p,
          parentTaskId: parent,
          title: "Foreign parent",
          creatorId: manager.id,
        },
      }),
    ).rejects.toThrow();
  });
  it("prevents project/parent changes, self-parenting and injected execution states", async () => {
    const p = await project(),
      id = await task(p);
    for (const extra of [
      { projectId: p },
      { parentTaskId: id },
      { creatorId: admin.id },
      { status: "completed" },
    ])
      expect(
        (await change(p, id, { action: "edit", title: "Changed", ...extra }))
          .status,
      ).toBe(400);
    await expect(
      db.task.create({
        data: {
          id: "m05-self",
          projectId: p,
          parentTaskId: "m05-self",
          title: "Self",
          creatorId: manager.id,
        },
      }),
    ).rejects.toThrow();
  });
  it("validates titles, estimates, priorities and dates on the server", async () => {
    const p = await project();
    for (const extra of [
      { title: " " },
      { estimatedHours: 0 },
      { estimatedHours: -3 },
      { estimatedHours: 0.001 },
      { priority: "urgent" },
      { dueDate: "2026-02-30" },
    ])
      expect((await create(p, extra)).status).toBe(400);
  });
  it("denies unauthenticated, missing, unrelated Manager and Administrator access", async () => {
    const p = await project(),
      id = await task(p);
    expect((await LIST(request(), context(p))).status).toBe(401);
    expect((await CREATE(request({}), context(p))).status).toBe(401);
    expect(
      (await DETAIL(request(undefined, manager.cookie), context("missing", id)))
        .status,
    ).toBe(404);
    for (const who of [other, admin]) {
      expect((await detail(p, id, who)).status).toBe(404);
      expect((await create(p, {}, who)).status).toBe(404);
      expect(
        (await change(p, id, { action: "cancel", reason: "Forged" }, who))
          .status,
      ).toBe(404);
    }
    expect((await detail(p, "missing")).status).toBe(404);
  });
  it("grants Head and explicit members read-only access without identity administration bypass", async () => {
    const p = await project(),
      id = await task(p);
    for (const who of [employee, admin])
      await projectChange(p, { action: "add_member", userId: who.id });
    for (const who of [employee, head, admin]) {
      expect((await detail(p, id, who)).status).toBe(200);
      expect((await create(p, {}, who)).status).toBe(403);
      expect(
        (await change(p, id, { action: "edit", title: "Forged" }, who)).status,
      ).toBe(403);
    }
    const data = await (await detail(p, id, employee)).json();
    expect(JSON.stringify(data)).not.toContain("@control-tower.test");
    expect(data.canManage).toBe(false);
  });
  it("revokes existing-session access after member removal and transfers editing authority immediately", async () => {
    const p = await project(),
      id = await task(p);
    await projectChange(p, { action: "add_member", userId: employee.id });
    expect((await detail(p, id, employee)).status).toBe(200);
    await projectChange(p, { action: "remove_member", userId: employee.id });
    expect((await detail(p, id, employee)).status).toBe(404);
    expect(
      (await LIST(request(undefined, employee.cookie), context(p))).status,
    ).toBe(404);
    await projectChange(p, { action: "transfer", managerId: other.id });
    expect(
      (await change(p, id, { action: "edit", title: "Old manager" })).status,
    ).toBe(403);
    expect(
      (await change(p, id, { action: "edit", title: "New manager" }, other))
        .status,
    ).toBe(200);
  });
  it("requires explicit child-first cancellation and retains all cancelled records as read-only", async () => {
    const p = await project(),
      parent = await task(p),
      child = await task(p, { parentTaskId: parent });
    expect(
      (await change(p, parent, { action: "cancel", reason: "Scope withdrawn" }))
        .status,
    ).toBe(409);
    expect(
      (await change(p, child, { action: "cancel", reason: " " })).status,
    ).toBe(400);
    expect(
      (
        await change(p, child, {
          action: "cancel",
          reason: "Evidence no longer required",
        })
      ).status,
    ).toBe(200);
    expect(
      (await change(p, parent, { action: "cancel", reason: "Scope withdrawn" }))
        .status,
    ).toBe(200);
    expect((await create(p, { parentTaskId: parent })).status).toBe(409);
    expect(
      (await change(p, child, { action: "edit", title: "Rewritten" })).status,
    ).toBe(409);
    expect(
      (await change(p, parent, { action: "cancel", reason: "Again" })).status,
    ).toBe(409);
    expect((await detail(p, parent)).status).toBe(200);
    expect(
      await db.task.count({ where: { projectId: p, status: "cancelled" } }),
    ).toBe(2);
  });
  it("blocks milestone/project completion and cancellation until open tasks are explicitly cancelled", async () => {
    const p = await project(),
      m = await milestone(p),
      id = await task(p, { milestoneId: m });
    for (const status of ["completed", "cancelled"]) {
      expect(
        (await projectChange(p, { action: "status", status })).status,
      ).toBe(409);
      expect(
        (
          await projectChange(p, {
            action: "milestone",
            milestoneId: m,
            milestone: {
              name: "Task checkpoint",
              targetDate: "2026-12-01",
              status,
              cancellationReason: status === "cancelled" ? "Withdrawn" : null,
            },
          })
        ).status,
      ).toBe(409);
    }
    await change(p, id, { action: "cancel", reason: "Scope removed" });
    expect(
      (await projectChange(p, { action: "status", status: "completed" }))
        .status,
    ).toBe(409);
    expect(
      (
        await projectChange(p, {
          action: "milestone",
          milestoneId: m,
          milestone: {
            name: "Task checkpoint",
            targetDate: "2026-12-01",
            status: "completed",
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (await projectChange(p, { action: "status", status: "completed" }))
        .status,
    ).toBe(200);
    expect((await create(p)).status).toBe(409);
    expect(
      (await change(p, id, { action: "edit", title: "After closure" })).status,
    ).toBe(409);
  });
  it("rejects attaching tasks to closed milestones until an explicit M04 reopen", async () => {
    const p = await project(),
      m = await milestone(p, { status: "completed" });
    expect((await create(p, { milestoneId: m })).status).toBe(409);
    const id = await task(p);
    expect(
      (await change(p, id, { action: "edit", title: "Move", milestoneId: m }))
        .status,
    ).toBe(409);
    await projectChange(p, {
      action: "milestone",
      milestoneId: m,
      milestone: {
        name: "Task checkpoint",
        targetDate: "2026-12-01",
        status: "planned",
      },
    });
    expect((await create(p, { milestoneId: m })).status).toBe(201);
    const cancelled = await milestone(p, {
      name: "Cancelled checkpoint",
      status: "cancelled",
      cancellationReason: "Removed",
    });
    expect((await create(p, { milestoneId: cancelled })).status).toBe(409);
  });
  it("searches, filters, paginates and sorts tasks by actual priority and nullable deadlines", async () => {
    const p = await project(),
      m = await milestone(p),
      low = await task(p, {
        title: "Brief low",
        priority: "low",
        dueDate: "2026-11-01",
      }),
      critical = await task(p, {
        title: "Brief critical",
        priority: "critical",
        milestoneId: m,
      }),
      high = await task(p, {
        title: "Other high",
        priority: "high",
        dueDate: "2026-12-01",
      });
    const list = async (query: string) =>
      await (
        await LIST(request(undefined, manager.cookie, `?${query}`), context(p))
      ).json();
    expect(
      (await list("taskSort=priority")).tasks.map((t: { id: string }) => t.id),
    ).toEqual([critical, high, low]);
    expect(
      (await list("taskSort=due")).tasks.map((t: { id: string }) => t.id),
    ).toEqual([low, high, critical]);
    expect(
      (
        await list(
          `taskQ=Brief&taskPriority=critical&taskMilestone=${m}&taskStatus=open`,
        )
      ).tasks.map((t: { id: string }) => t.id),
    ).toEqual([critical]);
    expect((await list("taskMilestone=none")).tasks).toHaveLength(2);
    expect((await list("taskPage=2")).tasks).toEqual([]);
    await change(p, critical, { action: "cancel", reason: "Removed" });
    expect((await list("taskStatus=cancelled")).tasks[0].id).toBe(critical);
  });
  it("rejects conflicting task edits using the shared project revision", async () => {
    const p = await project(),
      id = await task(p),
      v = await version(p);
    const results = await Promise.all([
      change(p, id, { action: "edit", title: "First" }, manager, v),
      change(p, id, { action: "edit", title: "Second" }, manager, v),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.adminActivity.count({
        where: { taskId: id, action: "task_updated" },
      }),
    ).toBe(1);
  });
  it("serializes task creation against project and milestone closure", async () => {
    for (const kind of ["project", "milestone"]) {
      const p = await project(),
        m = kind === "milestone" ? await milestone(p) : null,
        v = await version(p);
      const body = m
        ? {
            action: "milestone",
            milestoneId: m,
            milestone: {
              name: "Task checkpoint",
              targetDate: "2026-12-01",
              status: "completed",
            },
          }
        : { action: "status", status: "completed" };
      const results = await Promise.all([
        create(p, m ? { milestoneId: m } : {}, manager, v),
        projectChange(p, body, manager, v),
      ]);
      expect([results[0].status, results[1].status]).toSatisfy(
        (statuses: number[]) =>
          (statuses[0] === 201 && statuses[1] === 409) ||
          (statuses[0] === 409 && statuses[1] === 200),
      );
      const open = await db.task.count({
        where: { projectId: p, status: "open" },
      });
      const closed = m
        ? (await db.milestone.findUniqueOrThrow({ where: { id: m } }))
            .status === "completed"
        : (await db.project.findUniqueOrThrow({ where: { id: p } })).status ===
          "completed";
      expect(closed && open > 0).toBe(false);
    }
  });
  it("denies disabled sessions and untrusted mutation origins", async () => {
    const disabled = await identity("disabled"),
      p = await project(),
      id = await task(p);
    await projectChange(p, { action: "add_member", userId: disabled.id });
    await ACCOUNT(
      request({ action: "disable" }, admin.cookie),
      context(disabled.id),
    );
    expect((await detail(p, id, disabled)).status).toBe(401);
    const req = request(
      { title: "Bad", version: await version(p) },
      manager.cookie,
    );
    req.headers.set("origin", "https://untrusted.test");
    expect((await CREATE(req, context(p))).status).toBe(403);
  });
});

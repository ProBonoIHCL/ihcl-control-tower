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
import { PrismaClient, type Prisma } from "../../src/generated/prisma/client";
import { createAuth } from "../../src/lib/auth-config";
import { stopWorkSessions } from "../../src/lib/work-session-control";
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: undefined as unknown,
  clock: null as string | null,
}));
vi.mock("@/lib/db", () => ({ getDatabase: () => state.db }));
vi.mock("@/lib/auth", () => ({ getAuth: () => state.auth }));
vi.mock("../../src/lib/work-clock", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/lib/work-clock")>();
  return {
    ...actual,
    workClock: async (db: Parameters<typeof actual.workClock>[0]) =>
      state.clock ? new Date(state.clock) : actual.workClock(db),
  };
});
import { GET as REPORTS } from "../../src/app/api/reports/route";
import { POST as AUTH } from "../../src/app/api/auth/[...all]/route";
import { POST as PROJECT } from "../../src/app/api/projects/route";
import { POST as CHANGE_PROJECT } from "../../src/app/api/projects/[id]/route";
import { POST as PLAN } from "../../src/app/api/my-work/plan/route";
const origin = process.env.BETTER_AUTH_URL!;
if (
  !new URL(process.env.DATABASE_URL!).pathname.startsWith("/ihcl_ss_m02_test_")
)
  throw new Error("Use disposable database runner.");
const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  }),
  auth = createAuth(db),
  password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let manager: Identity,
  other: Identity,
  a: Identity,
  b: Identity,
  head: Identity,
  admin: Identity,
  p: string,
  q: string,
  sequence = 0,
  ip = 0;
const context = (id = p) => ({ params: Promise.resolve({ id }) });
function request(who?: Identity, query = "", body?: unknown) {
  return new Request(origin + "/api/reports" + query, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: who?.cookie ?? "",
      "x-real-ip": `192.0.2.${(++ip % 250) + 1}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function identity(name: string, role = "employee") {
  const made = await auth.api.createUser({
    body: {
      name: `M12 ${name}`,
      email: `m12-${name}@control-tower.test`,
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
    new Request(origin + "/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-real-ip": `198.51.100.${(++ip % 250) + 1}`,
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
const version = async (id = p) =>
  (await db.project.findUniqueOrThrow({ where: { id } })).version;
async function change(body: object, id = p, who = manager) {
  return CHANGE_PROJECT(
    request(who, "", { version: await version(id), ...body }),
    context(id),
  );
}
const read = async (who = manager, query = `?projectId=${p}`) => {
  const r = await REPORTS(request(who, query));
  expect(r.status).toBe(200);
  return r.json();
};
async function task(input: Partial<Prisma.TaskUncheckedCreateInput> = {}) {
  const status = input.status ?? "open",
    assigned =
      !!input.assigneeId ||
      ["in_progress", "in_review", "changes_requested", "completed"].includes(
        status,
      );
  return db.task.create({
    data: {
      title: `Real report task ${randomUUID()}`,
      projectId: p,
      creatorId: manager.id,
      status,
      ...(assigned
        ? {
            assigneeId: a.id,
            reviewerId: manager.id,
            assignedById: manager.id,
            assignedAt: new Date(),
            acknowledgedAt: new Date(),
            assignmentStatus: "accepted",
          }
        : {}),
      ...(status === "completed" ? { completedAt: new Date() } : {}),
      ...(status === "cancelled"
        ? { cancellationReason: "Cancelled report fixture" }
        : {}),
      ...input,
    },
  });
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  other = await identity("other", "manager");
  a = await identity("a");
  b = await identity("b");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
beforeEach(async () => {
  state.clock = null;
  sequence++;
  const create = async (who: Identity, suffix: string) => {
    const r = await PROJECT(
      request(who, "", {
        name: `Reports fixture ${sequence} ${suffix}`,
        targetDate: "2026-12-31",
      }),
    );
    expect(r.status).toBe(201);
    return (await r.json()).id as string;
  };
  p = await create(manager, "p");
  q = await create(other, "q");
  for (const [id, who] of [
    [p, manager],
    [q, other],
  ] as const)
    for (const member of [a, b])
      expect(
        (await change({ action: "add_member", userId: member.id }, id, who))
          .status,
      ).toBe(200);
  expect(
    (await change({ action: "add_member", userId: manager.id }, q, other))
      .status,
  ).toBe(200);
});
afterEach(async () => {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
    await stopWorkSessions(tx, manager.id, {}, "Disposable report cleanup");
  });
  await db.user.update({
    where: { id: manager.id },
    data: { banned: false, operationalRole: "manager" },
  });
});
afterAll(async () => {
  await db.$disconnect();
});
describe("authorized management reports", () => {
  it("scopes Managers before aggregation and rejects unrelated report statistics even for ordinary project members", async () => {
    await task({
      projectId: q,
      title: "Unrelated confidential delivery",
      status: "in_progress",
      assigneeId: a.id,
      reviewerId: other.id,
    });
    const data = await read();
    expect(data.totals.projects).toBe(1);
    expect(data.totals.open).toBe(0);
    expect(data.projects.rows[0].id).toBe(p);
    expect(JSON.stringify(data)).not.toContain(
      "Unrelated confidential delivery",
    );
    expect(
      (
        await REPORTS(
          request(manager, `?projectId=${q}&view=tasks&taskFilter=all`),
        )
      ).status,
    ).toBe(404);
    expect(
      (await read(manager, `?managerId=${other.id}`)).totals.projects,
    ).toBe(0);
    const all = await read(manager, "");
    expect(
      all.projects.rows.every(
        (row: { manager: { id: string } }) => row.manager.id === manager.id,
      ),
    ).toBe(true);
  });
  it("allows department visibility but denies employee, administrator and unauthenticated report APIs", async () => {
    expect((await REPORTS(request())).status).toBe(401);
    for (const who of [a, b, admin])
      expect((await REPORTS(request(who, `?projectId=${p}`))).status).toBe(403);
    expect((await read(head, `?projectId=${q}`)).projects.rows[0].id).toBe(q);
    expect((await read(head, "")).totals.projects).toBe(
      await db.project.count(),
    );
  });
  it("reconciles factual status/overdue totals and counts non-cancelled leaves without counting their parent", async () => {
    state.clock = "2026-11-03T06:30:00Z";
    await change({ action: "status", status: "active" });
    const parent = await task();
    await task({ parentTaskId: parent.id, status: "completed" });
    await task({ parentTaskId: parent.id, status: "cancelled" });
    await task({ status: "completed" });
    await task({
      assigneeId: a.id,
      dueDate: new Date("2026-11-02"),
      estimatedHours: 2.5,
    });
    await task({
      status: "in_progress",
      assigneeId: b.id,
      dueDate: new Date("2026-11-03"),
      estimatedHours: 3.25,
    });
    await task({ status: "cancelled" });
    const data = await read();
    expect(data.totals).toEqual({
      projects: 1,
      active: 1,
      open: 3,
      completed: 2,
      overdue: 1,
      reviews: 0,
      blockers: 0,
    });
    const project = data.projects.rows[0];
    expect(project.leafTotal).toBe(4);
    expect(project.leafCompleted).toBe(2);
    expect(project.completion).toBe(50);
    for (const [filter, count] of [
      ["open", 3],
      ["completed", 2],
      ["overdue", 1],
      ["all", 7],
    ] as const)
      expect(
        (await read(manager, `?projectId=${p}&view=tasks&taskFilter=${filter}`))
          .tasks.total,
      ).toBe(count);
    const alice = data.workload.rows.find((r: { id: string }) => r.id === a.id),
      bob = data.workload.rows.find((r: { id: string }) => r.id === b.id);
    expect(alice.open).toBe(1);
    expect(alice.overdue).toBe(1);
    expect(alice.estimatedHours).toBe(2.5);
    expect(bob.inProgress).toBe(1);
    expect(bob.estimatedHours).toBe(3.25);
    for (const [filter, count] of [
      ["assigned", 1],
      ["assigned_overdue", 1],
      ["in_progress", 0],
    ] as const)
      expect(
        (
          await read(
            manager,
            `?projectId=${p}&view=tasks&employeeId=${a.id}&taskFilter=${filter}`,
          )
        ).tasks.total,
      ).toBe(count);
  });
  it("shows No tasks for empty/cancelled-only leaf sets rather than fictional progress", async () => {
    expect((await read()).projects.rows[0].completion).toBeNull();
    const parent = await task({ status: "completed" });
    await task({ parentTaskId: parent.id, status: "cancelled" });
    expect((await read()).projects.rows[0].completion).toBeNull();
  });
  it("reports valid review backlogs, blocker owners and management fallback using the existing court rules", async () => {
    const review = await task({ status: "in_review" });
    await db.taskSubmission.create({
      data: {
        taskId: review.id,
        authorId: a.id,
        reviewerId: manager.id,
        note: "Awaiting decision",
      },
    });
    const employeeReview = await task({
      status: "in_review",
      reviewerId: b.id,
    });
    await db.taskSubmission.create({
      data: {
        taskId: employeeReview.id,
        authorId: a.id,
        reviewerId: b.id,
        note: "Employee reviewer",
      },
    });
    const blocked = await task({ status: "in_progress", assigneeId: b.id });
    const blocker = await db.taskBlocker.create({
      data: {
        taskId: blocked.id,
        type: "other",
        reason: "Need information",
        resolverId: a.id,
        reportedById: b.id,
      },
    });
    const rejected = await task({
      assigneeId: a.id,
      assignmentStatus: "rejected",
      rejectionReason: "Capacity conflict",
    });
    const unassigned = await task();
    let data = await read();
    expect(data.totals.reviews).toBe(2);
    expect(data.totals.blockers).toBe(1);
    expect(data.attention.rows.map((r: { id: string }) => r.id)).toEqual(
      expect.arrayContaining([review.id, rejected.id, unassigned.id]),
    );
    expect(
      data.attention.rows.some(
        (r: { id: string }) => r.id === employeeReview.id,
      ),
    ).toBe(false);
    expect(
      data.attention.rows.some((r: { id: string }) => r.id === blocked.id),
    ).toBe(false);
    expect(
      (await read(manager, `?projectId=${p}&taskFilter=blockers`)).tasks.rows[0]
        .actionOwner.id,
    ).toBe(a.id);
    await db.taskBlocker.update({
      where: { id: blocker.id },
      data: { resolverUnavailableAt: new Date() },
    });
    data = await read();
    expect(
      data.attention.rows.find((r: { id: string }) => r.id === blocked.id)
        .actionOwner.id,
    ).toBe(manager.id);
    expect(
      (
        await read(manager, `?projectId=${p}&taskFilter=management`)
      ).tasks.rows.some((r: { id: string }) => r.id === blocked.id),
    ).toBe(true);
    await db.projectMembership.updateMany({
      where: { projectId: p, userId: b.id },
      data: { removedAt: new Date() },
    });
    expect((await read()).totals.reviews).toBe(1);
  });
  it("includes only active interval overlap in the current week, retains correction allocation and snapshots running sessions", async () => {
    state.clock = "2026-11-03T06:30:00Z";
    const ta = await task({ status: "in_progress" }),
      tb = await task({ status: "in_progress", assigneeId: b.id });
    const stopped = await db.workSession.create({
      data: {
        taskId: ta.id,
        employeeId: a.id,
        startRequestId: randomUUID(),
        state: "stopped",
        startedAt: new Date("2026-11-01T18:00Z"),
        stoppedAt: new Date("2026-11-01T20:30Z"),
        stopReason: "Recorded work",
        recordedMilliseconds: 5400000n,
        version: 2,
        intervals: {
          create: [
            {
              startedAt: new Date("2026-11-01T18:00Z"),
              endedAt: new Date("2026-11-01T19:00Z"),
            },
            {
              startedAt: new Date("2026-11-01T20:00Z"),
              endedAt: new Date("2026-11-01T20:30Z"),
            },
          ],
        },
        corrections: {
          create: {
            actorId: manager.id,
            revision: 2,
            previousMilliseconds: 5400000n,
            correctedMilliseconds: 3600000n,
            reason: "Retain first hour",
          },
        },
      },
    });
    await db.workSession.create({
      data: {
        taskId: ta.id,
        employeeId: a.id,
        startRequestId: randomUUID(),
        state: "paused",
        startedAt: new Date("2026-11-03T04:00Z"),
        recordedMilliseconds: 600000n,
        version: 2,
        intervals: {
          create: {
            startedAt: new Date("2026-11-03T04:00Z"),
            endedAt: new Date("2026-11-03T04:10Z"),
          },
        },
      },
    });
    await db.workSession.create({
      data: {
        taskId: tb.id,
        employeeId: b.id,
        startRequestId: randomUUID(),
        state: "running",
        startedAt: new Date("2026-11-03T05:30Z"),
        intervals: { create: { startedAt: new Date("2026-11-03T05:30Z") } },
      },
    });
    const outside = await task({
      projectId: q,
      status: "completed",
      reviewerId: other.id,
    });
    await db.workSession.create({
      data: {
        taskId: outside.id,
        employeeId: a.id,
        startRequestId: randomUUID(),
        state: "stopped",
        startedAt: new Date("2026-11-03T01:00Z"),
        stoppedAt: new Date("2026-11-03T02:00Z"),
        stopReason: "Other scope",
        recordedMilliseconds: 3600000n,
        intervals: {
          create: {
            startedAt: new Date("2026-11-03T01:00Z"),
            endedAt: new Date("2026-11-03T02:00Z"),
          },
        },
      },
    });
    const before = await db.workSession.findMany({
      where: { taskId: { in: [ta.id, tb.id] } },
      include: { intervals: true, corrections: true },
      orderBy: { id: "asc" },
    });
    let data = await read();
    expect(data.week).toEqual({
      startDate: "2026-11-02",
      endDate: "2026-11-08",
    });
    expect(
      data.workload.rows.find((r: { id: string }) => r.id === a.id)
        .recordedMilliseconds,
    ).toBe(2400000);
    expect(
      data.workload.rows.find((r: { id: string }) => r.id === b.id)
        .recordedMilliseconds,
    ).toBe(3600000);
    state.clock = "2026-11-03T06:35:00Z";
    data = await read();
    expect(
      data.workload.rows.find((r: { id: string }) => r.id === a.id)
        .recordedMilliseconds,
    ).toBe(2400000);
    expect(
      data.workload.rows.find((r: { id: string }) => r.id === b.id)
        .recordedMilliseconds,
    ).toBe(3900000);
    expect(
      await db.workSession.findMany({
        where: { taskId: { in: [ta.id, tb.id] } },
        include: { intervals: true, corrections: true },
        orderBy: { id: "asc" },
      }),
    ).toEqual(before);
    expect(
      (await db.workSession.findUniqueOrThrow({ where: { id: stopped.id } }))
        .recordedMilliseconds,
    ).toBe(5400000n);
    expect(
      (await read(head, `?projectId=${q}`)).workload.rows.find(
        (r: { id: string }) => r.id === a.id,
      ).recordedMilliseconds,
    ).toBe(3600000);
  });
  it("keeps personal plans private and reporting read-only", async () => {
    const t = await task({ assigneeId: a.id });
    expect(
      (
        await PLAN(
          request(a, "", {
            projectId: p,
            taskId: t.id,
            projectVersion: await version(),
            version: 0,
            plannedDate: "2099-06-17",
          }),
        )
      ).status,
    ).toBe(200);
    const before = await db.task.findUniqueOrThrow({ where: { id: t.id } }),
      history = await db.adminActivity.count();
    for (const who of [manager, head]) {
      const text = JSON.stringify(await read(who));
      expect(text).not.toContain("plannedDate");
      expect(text).not.toContain("2099-06-17");
      expect(text).not.toContain("taskPlan");
    }
    expect(await db.task.findUniqueOrThrow({ where: { id: t.id } })).toEqual(
      before,
    );
    expect(await db.adminActivity.count()).toBe(history);
  });
  it("filters project delivery, targets and task drill-downs in one consistent authorized scope", async () => {
    state.clock = "2026-11-03T06:30Z";
    await db.project.update({
      where: { id: p },
      data: { status: "active", targetDate: new Date("2026-11-05") },
    });
    await task({ dueDate: new Date("2026-11-02") });
    const blocked = await task({ status: "in_progress" });
    await db.taskBlocker.create({
      data: {
        taskId: blocked.id,
        type: "other",
        reason: "Waiting",
        reportedById: a.id,
        resolverId: b.id,
      },
    });
    await db.milestone.create({
      data: {
        projectId: p,
        name: "Near target",
        position: 0,
        targetDate: new Date("2026-11-04"),
      },
    });
    const data = await read(
      head,
      `?q=${encodeURIComponent(`Reports fixture ${sequence}`)}&managerId=${manager.id}&status=active&overdue=yes&blocked=yes`,
    );
    expect(data.projects.total).toBe(1);
    expect(data.totals.overdue).toBe(1);
    expect(data.totals.blockers).toBe(1);
    expect(data.targets.projectTotal).toBe(1);
    expect(data.targets.milestones.total).toBe(1);
    expect(
      (await read(manager, `?projectId=${p}&taskFilter=overdue`)).tasks.total,
    ).toBe(data.totals.overdue);
    expect(
      (await read(manager, `?projectId=${p}&taskFilter=blockers`)).tasks.total,
    ).toBe(data.totals.blockers);
  });
  it("paginates real task records and derives exact counts across bounded query batches", async () => {
    await db.task.createMany({
      data: Array.from({ length: 260 }, (_, i) => ({
        id: `m12-${sequence}-${i}`,
        projectId: p,
        creatorId: manager.id,
        title: `Delivery batch ${i}`,
      })),
    });
    const start = performance.now(),
      first = await read(manager, `?projectId=${p}&taskFilter=open`),
      elapsed = performance.now() - start,
      second = await read(
        manager,
        `?projectId=${p}&taskFilter=open&taskPage=2`,
      );
    expect(first.totals.open).toBe(260);
    expect(first.tasks.total).toBe(260);
    expect(first.tasks.rows).toHaveLength(25);
    expect(second.tasks.rows).toHaveLength(25);
    expect(
      new Set([...first.tasks.rows, ...second.tasks.rows].map((r) => r.id))
        .size,
    ).toBe(50);
    console.log(
      `M12 report: 260-task scoped snapshot ${Math.round(elapsed)}ms; returned 25 task rows.`,
    );
  });
  it("rechecks manager transfer, revoked membership, role changes and account disabling with existing sessions", async () => {
    expect(
      (await change({ action: "transfer", managerId: other.id }, p, head))
        .status,
    ).toBe(200);
    expect((await REPORTS(request(manager, `?projectId=${p}`))).status).toBe(
      404,
    );
    expect((await read(other)).projects.rows[0].manager.id).toBe(other.id);
    await db.projectMembership.updateMany({
      where: { projectId: q, userId: other.id },
      data: { removedAt: new Date() },
    });
    expect((await REPORTS(request(other, `?projectId=${q}`))).status).toBe(404);
    await db.user.update({
      where: { id: manager.id },
      data: { operationalRole: "employee" },
    });
    expect((await REPORTS(request(manager))).status).toBe(403);
    await db.user.update({ where: { id: manager.id }, data: { banned: true } });
    expect((await REPORTS(request(manager))).status).toBe(401);
  });
});

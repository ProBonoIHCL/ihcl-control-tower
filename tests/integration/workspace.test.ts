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
import { localCalendarDate } from "../../src/lib/project-rules";
import { personalWorkTime } from "../../src/lib/work-session-data";
import { stopWorkSessions } from "../../src/lib/work-session-control";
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
import { POST as BLOCK } from "../../src/app/api/projects/[id]/tasks/[taskId]/blockers/route";
import { POST as TIMER } from "../../src/app/api/projects/[id]/tasks/[taskId]/work-sessions/route";
import { GET as WORK } from "../../src/app/api/my-work/route";
import { POST as PLAN } from "../../src/app/api/my-work/plan/route";
const origin = process.env.BETTER_AUTH_URL!;
if (
  !new URL(process.env.DATABASE_URL!).pathname.startsWith("/ihcl_ss_m02_test_")
)
  throw new Error("Use isolated runner.");
const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  }),
  auth = createAuth(db),
  password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let a: Identity,
  b: Identity,
  manager: Identity,
  head: Identity,
  admin: Identity,
  p: string,
  t: string,
  ip = 0,
  sequence = 0;
const ctx = () => ({ params: Promise.resolve({ id: p, taskId: t }) });
function req(body?: unknown, who?: Identity, query = "") {
  return new Request(origin + "/api/my-work" + query, {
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
      name: `M11 ${name}`,
      email: `m11-${name}@control-tower.test`,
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
const version = async () =>
  (await db.project.findUniqueOrThrow({ where: { id: p } })).version;
const assign = async (body: object, who = manager) =>
  ASSIGN(req({ version: await version(), ...body }, who), ctx());
const life = async (body: object, who = a) =>
  LIFE(req({ version: await version(), ...body }, who), ctx());
const work = async (who = a, query = "") =>
  (await WORK(req(undefined, who, query))).json();
async function plan(date: string | null, who = a, extra: object = {}) {
  const prior = await db.taskPlan.findUnique({
    where: { employeeId_taskId: { employeeId: who.id, taskId: t } },
  });
  return PLAN(
    req(
      {
        projectId: p,
        taskId: t,
        projectVersion: await version(),
        version: prior?.version ?? 0,
        plannedDate: date,
        ...extra,
      },
      who,
    ),
  );
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
beforeEach(async () => {
  a = await identity(`a-${++sequence}`);
  b = await identity(`b-${sequence}`);
  const r = await PROJECT(
    req({ name: `Workspace ${sequence}`, targetDate: "2026-12-31" }, manager),
  );
  expect(r.status).toBe(201);
  p = (await r.json()).id;
  for (const u of [a, b])
    expect(
      (
        await PROJECT_CHANGE(
          req(
            { action: "add_member", userId: u.id, version: await version() },
            manager,
          ),
          ctx(),
        )
      ).status,
    ).toBe(200);
  const made = await TASK(
    req(
      { title: `Workspace task ${sequence}`, version: await version() },
      manager,
    ),
    ctx(),
  );
  expect(made.status).toBe(201);
  t = (await made.json()).id;
  expect((await assign({ action: "assign", assigneeId: a.id })).status).toBe(
    200,
  );
});
afterEach(async () => {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
    await stopWorkSessions(tx, manager.id, {}, "Disposable workspace cleanup");
  });
});
afterAll(async () => {
  await db.$disconnect();
});
describe("My Work workspace", () => {
  it("is current-user private, with accurate acknowledgement and accepted/active sections", async () => {
    expect((await WORK(req())).status).toBe(401);
    let data = await work();
    expect(data.counts.needs).toBe(1);
    expect(data.sections.needs.tasks[0].id).toBe(t);
    expect(data.sections.active.total).toBe(0);
    expect(
      (await work(b, `?userId=${a.id}&employeeId=${a.id}`)).sections.needs
        .total,
    ).toBe(0);
    expect((await assign({ action: "accept" }, a)).status).toBe(200);
    data = await work();
    expect(data.sections.active.tasks[0].status).toBe("open");
    expect(data.sections.needs.tasks[0].reason).toBe("Ready to start");
    expect((await life({ action: "start" })).status).toBe(200);
    data = await work();
    expect(data.sections.active.tasks[0].status).toBe("in_progress");
    expect(
      (await work(a, "?status=in_review&q=absent")).sections.active.total,
    ).toBe(0);
    expect((await work()).counts.needs).toBe(1);
  });
  it("moves review responsibility and waiting counts through changes, resubmission and approval", async () => {
    await assign({ action: "accept" }, a);
    await life({ action: "start" });
    await life({ action: "submit", note: "Evidence for reviewer" });
    let mine = await work();
    const review = await work(manager);
    expect(mine.counts.waiting).toBe(1);
    expect(mine.counts.needs).toBe(0);
    expect(mine.sections.active.tasks[0].status).toBe("in_review");
    expect(mine.sections.waiting.tasks[0].waitingSince).toBeTruthy();
    expect(
      review.sections.needs.tasks.find((r: { id: string }) => r.id === t)
        .reason,
    ).toBe("Review decision required");
    expect((await work(b)).counts.needs).toBe(0);
    let submission = await db.taskSubmission.findFirstOrThrow({
      where: { taskId: t, decision: null },
    });
    await life(
      {
        action: "changes",
        submissionId: submission.id,
        note: "Please include results",
      },
      manager,
    );
    expect((await work()).sections.needs.tasks[0].reason).toBe(
      "Changes requested",
    );
    await life({ action: "resume" });
    await life({ action: "submit", note: "Corrected evidence" });
    submission = await db.taskSubmission.findFirstOrThrow({
      where: { taskId: t, decision: null },
    });
    await life({ action: "approve", submissionId: submission.id }, manager);
    mine = await work();
    expect(mine.counts).toEqual({ needs: 0, dueSoon: 0, waiting: 0 });
    expect(mine.sections.active.total).toBe(0);
  });
  it("routes blockers and unavailable-resolver management fallback through authoritative ownership", async () => {
    await assign({ action: "accept" }, a);
    await life({ action: "start" });
    const r = await BLOCK(
      req(
        {
          action: "report",
          version: await version(),
          type: "other",
          reason: "Need a drawing",
          resolverId: b.id,
        },
        a,
      ),
      ctx(),
    );
    expect(r.status).toBe(200);
    expect((await work()).counts.waiting).toBe(1);
    expect((await work()).sections.waiting.tasks[0].actionOwner.id).toBe(b.id);
    expect((await work(b)).sections.needs.tasks[0].reason).toBe(
      "Blocker to resolve",
    );
    const blockerBefore = await db.taskBlocker.findFirstOrThrow({
      where: { taskId: t, status: "open" },
    });
    expect((await plan(localCalendarDate())).status).toBe(200);
    expect(
      await db.taskBlocker.findFirstOrThrow({
        where: { taskId: t, status: "open" },
      }),
    ).toEqual(blockerBefore);
    expect((await work()).sections.waiting.tasks[0].actionOwner.id).toBe(b.id);
    await db.taskBlocker.updateMany({
      where: { taskId: t, status: "open" },
      data: { resolverUnavailableAt: new Date() },
    });
    expect((await work(b)).counts.needs).toBe(0);
    expect(
      (await work(manager)).sections.needs.tasks.find(
        (r: { id: string }) => r.id === t,
      ).actionOwner.id,
    ).toBe(manager.id);
  });
  it("counts due dates without counting terminal/unassigned work and uses bounded pagination", async () => {
    const today = localCalendarDate(),
      date = (days: number) => {
        const d = new Date(today);
        d.setUTCDate(d.getUTCDate() + days);
        return d;
      };
    await db.task.update({ where: { id: t }, data: { dueDate: date(0) } });
    await db.task.createMany({
      data: Array.from({ length: 28 }, (_, i) => ({
        id: `m11-${sequence}-${i}`,
        title: `Count ${i}`,
        projectId: p,
        creatorId: manager.id,
        assigneeId: a.id,
        reviewerId: manager.id,
        assignedById: manager.id,
        assignedAt: new Date(),
        assignmentStatus: "pending_acceptance",
        dueDate: date(i === 0 ? -1 : i === 1 ? 8 : 7),
      })),
    });
    const first = await work(),
      second = await work(a, "?actionPage=2");
    expect(first.counts.needs).toBe(29);
    expect(first.counts.dueSoon).toBe(27);
    expect(first.sections.needs.tasks).toHaveLength(25);
    expect(second.sections.needs.tasks).toHaveLength(4);
    expect(first.sections.needs.tasks[0].overdue).toBe(true);
    expect(
      new Set(
        [...first.sections.needs.tasks, ...second.sections.needs.tasks].map(
          (r) => r.id,
        ),
      ).size,
    ).toBe(29);
  });
  it("creates, moves and removes a personal plan without touching task, project, history, blockers or time", async () => {
    await assign({ action: "accept" }, a);
    await life({ action: "start" });
    const started = await TIMER(
      req(
        {
          action: "start",
          projectVersion: await version(),
          requestId: randomUUID(),
        },
        a,
      ),
      ctx(),
    );
    expect(started.status).toBe(200);
    const task = await db.task.findUniqueOrThrow({ where: { id: t } }),
      project = await db.project.findUniqueOrThrow({ where: { id: p } }),
      sessions = await db.workSession.findMany({
        where: { taskId: t },
        include: { intervals: true },
      }),
      history = await db.adminActivity.count({ where: { taskId: t } });
    expect((await plan(localCalendarDate())).status).toBe(200);
    expect((await work()).sections.today.tasks[0].id).toBe(t);
    expect(await db.task.findUniqueOrThrow({ where: { id: t } })).toEqual(task);
    expect(await db.project.findUniqueOrThrow({ where: { id: p } })).toEqual(
      project,
    );
    expect(
      await db.workSession.findMany({
        where: { taskId: t },
        include: { intervals: true },
      }),
    ).toEqual(sessions);
    expect(await db.adminActivity.count({ where: { taskId: t } })).toBe(
      history,
    );
    expect((await plan("2026-12-01")).status).toBe(200);
    expect((await work()).sections.today.total).toBe(0);
    expect(
      (await work()).sections.upcoming.tasks[0].plan.plannedDate.slice(0, 10),
    ).toBe("2026-12-01");
    expect((await plan(null)).status).toBe(200);
    expect(
      await db.taskPlan.count({
        where: { taskId: t, plannedDate: { not: null } },
      }),
    ).toBe(0);
    expect((await plan(localCalendarDate(), a, { version: 0 })).status).toBe(
      409,
    );
    const detail = await DETAIL(req(undefined, a), ctx());
    expect(JSON.stringify(await detail.json())).not.toContain("plannedDate");
  });
  it("rejects invalid, spoofed, non-assignee, read-only and stale/concurrent planning requests", async () => {
    const today = localCalendarDate();
    expect((await plan(today, b)).status).toBe(403);
    expect((await plan(today, head)).status).toBe(403);
    expect((await plan(today, admin)).status).toBe(404);
    expect((await plan("2026-02-30")).status).toBe(400);
    expect((await plan(today, a, { employeeId: b.id })).status).toBe(400);
    const body = {
      projectId: p,
      taskId: t,
      projectVersion: await version(),
      version: 0,
      plannedDate: today,
    };
    const results = await Promise.all([PLAN(req(body, a)), PLAN(req(body, a))]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(1);
    expect(
      (await PLAN(req({ ...body, plannedDate: "2026-12-02" }, a))).status,
    ).toBe(409);
    expect((await work(head)).sections.today.total).toBe(0);
    expect((await work(manager)).sections.today.total).toBe(0);
    expect((await work(admin)).sections.today.total).toBe(0);
  });
  it("expires plans on reassignment and terminal work, including reopening and racing changes", async () => {
    await plan(localCalendarDate());
    await assign({ action: "assign", assigneeId: b.id });
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(0);
    await assign({ action: "assign", assigneeId: a.id });
    expect((await work()).sections.today.total).toBe(0);
    await assign({ action: "accept" }, a);
    await life({ action: "start" });
    await plan(localCalendarDate());
    await life({ action: "submit", note: "Ready to review" });
    const submission = await db.taskSubmission.findFirstOrThrow({
      where: { taskId: t, decision: null },
    });
    await life({ action: "approve", submissionId: submission.id }, manager);
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(0);
    await life({ action: "reopen", reason: "Follow-up work" }, manager);
    expect((await work()).sections.today.total).toBe(0);
    const results = await Promise.all([
      plan(localCalendarDate()),
      assign({ action: "assign", assigneeId: b.id }),
    ]);
    expect(results[1].status).toBe(200);
    expect([200, 403, 409]).toContain(results[0].status);
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(0);
  });
  it("limits cleanup to the affected assignment while preserving other employees' plans, history and time", async () => {
    const otherTasks: string[] = [];
    const context = (taskId: string) => ({
      params: Promise.resolve({ id: p, taskId }),
    });
    for (const owner of [a, b]) {
      const made = await TASK(
        req(
          {
            title: `Other personal work ${owner.id}`,
            version: await version(),
          },
          manager,
        ),
        ctx(),
      );
      expect(made.status).toBe(201);
      const taskId = (await made.json()).id as string;
      otherTasks.push(taskId);
      expect(
        (
          await ASSIGN(
            req(
              {
                action: "assign",
                assigneeId: owner.id,
                version: await version(),
              },
              manager,
            ),
            context(taskId),
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await PLAN(
            req(
              {
                projectId: p,
                taskId,
                projectVersion: await version(),
                version: 0,
                plannedDate:
                  owner.id === a.id ? localCalendarDate() : "2099-06-17",
              },
              owner,
            ),
          )
        ).status,
      ).toBe(200);
    }
    const otherId = otherTasks[0];
    expect(
      (
        await ASSIGN(
          req({ action: "accept", version: await version() }, a),
          context(otherId),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await LIFE(
          req({ action: "start", version: await version() }, a),
          context(otherId),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await TIMER(
          req(
            {
              action: "start",
              projectVersion: await version(),
              requestId: randomUUID(),
            },
            a,
          ),
          context(otherId),
        )
      ).status,
    ).toBe(200);
    expect((await plan(localCalendarDate())).status).toBe(200);
    const plansBefore = await db.taskPlan.findMany({
      where: { taskId: { in: otherTasks } },
      orderBy: { id: "asc" },
    });
    const historyBefore = await db.adminActivity.findMany({
      where: { taskId: { in: otherTasks } },
      orderBy: { id: "asc" },
    });
    const timeBefore = await db.workSession.findMany({
      where: { taskId: { in: [t, ...otherTasks] } },
      include: { intervals: true, corrections: true },
      orderBy: { id: "asc" },
    });
    const taskHistoryBefore = await db.adminActivity.findMany({
      where: { taskId: t },
      orderBy: { id: "asc" },
    });
    expect((await assign({ action: "assign", assigneeId: b.id })).status).toBe(
      200,
    );
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(0);
    expect((await plan(localCalendarDate(), b)).status).toBe(200);
    expect(
      (
        await TASK_CHANGE(
          req(
            {
              action: "cancel",
              version: await version(),
              reason: "Withdraw this assignment only",
            },
            manager,
          ),
          ctx(),
        )
      ).status,
    ).toBe(200);
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(0);
    expect(
      await db.taskPlan.findMany({
        where: { taskId: { in: otherTasks } },
        orderBy: { id: "asc" },
      }),
    ).toEqual(plansBefore);
    expect(
      await db.adminActivity.findMany({
        where: { taskId: { in: otherTasks } },
        orderBy: { id: "asc" },
      }),
    ).toEqual(historyBefore);
    expect(
      await db.workSession.findMany({
        where: { taskId: { in: [t, ...otherTasks] } },
        include: { intervals: true, corrections: true },
        orderBy: { id: "asc" },
      }),
    ).toEqual(timeBefore);
    const historyAfter = await db.adminActivity.findMany({
      where: { taskId: t },
      orderBy: { id: "asc" },
    });
    expect(
      historyAfter.filter((row) =>
        taskHistoryBefore.some((old) => old.id === row.id),
      ),
    ).toEqual(taskHistoryBefore);
    expect(
      historyAfter
        .filter((row) => !taskHistoryBefore.some((old) => old.id === row.id))
        .map((row) => row.action)
        .sort(),
    ).toEqual(["task_cancelled", "task_reassigned"]);
    expect(
      JSON.stringify(await work(a, `?userId=${b.id}&employeeId=${b.id}`)),
    ).not.toContain("2099-06-17");
    expect(
      (
        await PLAN(
          req(
            {
              projectId: p,
              taskId: otherTasks[1],
              projectVersion: await version(),
              version: 1,
              plannedDate: localCalendarDate(),
            },
            a,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      await db.taskPlan.findMany({
        where: { taskId: { in: otherTasks } },
        orderBy: { id: "asc" },
      }),
    ).toEqual(plansBefore);
  });
  it("clears cancelled plans and denies disabled/revoked sessions", async () => {
    await plan(localCalendarDate());
    expect(
      (
        await TASK_CHANGE(
          req(
            {
              action: "cancel",
              version: await version(),
              reason: "No longer needed",
            },
            manager,
          ),
          ctx(),
        )
      ).status,
    ).toBe(200);
    expect(await db.taskPlan.count({ where: { taskId: t } })).toBe(0);
    await db.user.update({ where: { id: a.id }, data: { banned: true } });
    expect((await WORK(req(undefined, a))).status).toBe(401);
    expect((await plan(localCalendarDate())).status).toBe(401);
    await db.projectMembership.updateMany({
      where: { projectId: p, userId: b.id },
      data: { removedAt: new Date() },
    });
    expect((await work(b)).counts.needs).toBe(0);
    expect(
      (
        await PLAN(
          req(
            {
              projectId: p,
              taskId: t,
              projectVersion: await version(),
              version: 0,
              plannedDate: localCalendarDate(),
            },
            b,
          ),
        )
      ).status,
    ).toBe(404);
    const time = await personalWorkTime(db, req(undefined, b).headers);
    expect((await work(b)).time.todayMilliseconds).toBe(time.todayMilliseconds);
  });
});

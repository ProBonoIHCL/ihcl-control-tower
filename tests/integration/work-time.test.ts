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
import * as control from "../../src/lib/work-session-control";
import * as clock from "../../src/lib/work-clock";
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: undefined as unknown,
}));
vi.mock("@/lib/db", () => ({ getDatabase: () => state.db }));
vi.mock("@/lib/auth", () => ({ getAuth: () => state.auth }));
import { POST as AUTH } from "../../src/app/api/auth/[...all]/route";
import { POST as PROJECT } from "../../src/app/api/projects/route";
import {
  POST as PROJECT_CHANGE,
  GET as PROJECT_DETAIL,
} from "../../src/app/api/projects/[id]/route";
import { POST as TASK } from "../../src/app/api/projects/[id]/tasks/route";
import {
  POST as TASK_CHANGE,
  GET as DETAIL,
} from "../../src/app/api/projects/[id]/tasks/[taskId]/route";
import { POST as ASSIGN } from "../../src/app/api/projects/[id]/tasks/[taskId]/assignment/route";
import { POST as LIFE } from "../../src/app/api/projects/[id]/tasks/[taskId]/lifecycle/route";
import {
  GET as TIMES,
  POST as TIMER,
} from "../../src/app/api/projects/[id]/tasks/[taskId]/work-sessions/route";
import { GET as PERSONAL } from "../../src/app/api/work-sessions/route";
import { GET as MY_WORK } from "../../src/app/api/my-work/route";
import { POST as ACCOUNT } from "../../src/app/api/users/[id]/route";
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
let a: Identity,
  b: Identity,
  manager: Identity,
  other: Identity,
  head: Identity,
  admin: Identity,
  ip = 1,
  sequence = 0;
let now = new Date("2026-10-30T10:00:00Z");
function request(body?: unknown, who?: Identity) {
  return new Request(`${origin}/api/work-sessions`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: who?.cookie ?? "",
      "x-real-ip": `192.0.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`,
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
      name: `M08 ${name}`,
      email: `m08-${name}@control-tower.test`,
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
        "x-real-ip": `203.0.113.${(ip++ % 250) + 1}`,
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
async function project(p: string, input: object) {
  return PROJECT_CHANGE(
    request({ version: await version(p), ...input }, manager),
    ctx(p),
  );
}
async function assign(p: string, t: string, input: object, who = manager) {
  return ASSIGN(
    request({ version: await version(p), ...input }, who),
    ctx(p, t),
  );
}
async function life(p: string, t: string, input: object, who = a) {
  return LIFE(request({ version: await version(p), ...input }, who), ctx(p, t));
}
async function task(p: string, title = "Timed work") {
  const r = await TASK(
    request({ version: await version(p), title }, manager),
    ctx(p),
  );
  expect(r.status).toBe(201);
  return (await r.json()).id as string;
}
async function fixture(started = true) {
  const r = await PROJECT(
    request({ name: "Timer project", targetDate: "2026-12-31" }, manager),
  );
  expect(r.status).toBe(201);
  const p = (await r.json()).id as string;
  for (const u of [a, b])
    await project(p, { action: "add_member", userId: u.id });
  const t = await task(p);
  await assign(p, t, { action: "assign", assigneeId: a.id });
  await assign(p, t, { action: "accept" }, a);
  if (started) expect((await life(p, t, { action: "start" })).status).toBe(200);
  return { p, t };
}
async function start(p: string, t: string, who = a, requestId = randomUUID()) {
  return TIMER(
    request(
      { action: "start", projectVersion: await version(p), requestId },
      who,
    ),
    ctx(p, t),
  );
}
async function change(
  p: string,
  t: string,
  s: string,
  action: string,
  who = a,
  v?: number,
  extra: object = {},
) {
  const row = await db.workSession.findUniqueOrThrow({ where: { id: s } });
  return TIMER(
    request({ action, sessionId: s, version: v ?? row.version, ...extra }, who),
    ctx(p, t),
  );
}
async function madeSession(p: string, t: string) {
  const r = await start(p, t);
  expect(r.status).toBe(200);
  return (await r.json()).id as string;
}
const time = async (p: string, t: string, who = a) =>
  (await TIMES(request(undefined, who), ctx(p, t))).json();
const personal = async (who = a) =>
  (await PERSONAL(request(undefined, who))).json();
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  b = await identity("b");
  other = await identity("other", "manager");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
beforeEach(async () => {
  now = new Date("2026-10-30T10:00:00Z");
  vi.spyOn(clock, "workClock").mockImplementation(async () => new Date(now));
  a = await identity(`employee-${++sequence}`);
});
afterEach(async () => {
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      await control.stopWorkSessions(
        tx,
        manager.id,
        {},
        "Disposable test cleanup.",
      );
    });
  } finally {
    vi.restoreAllMocks();
  }
});
afterAll(async () => {
  await db.$disconnect();
});
describe("persistent work sessions", () => {
  it("uses server time and a stable request key; replay never creates a second session", async () => {
    const { p, t } = await fixture(),
      key = randomUUID();
    const r = await start(p, t, a, key);
    expect(r.status).toBe(200);
    const s = (await r.json()).id;
    expect((await (await start(p, t, a, key)).json()).id).toBe(s);
    expect(await db.workSession.count({ where: { taskId: t } })).toBe(1);
    const row = await db.workSession.findUniqueOrThrow({ where: { id: s } });
    expect(row.startedAt).toEqual(now);
    expect(row.state).toBe("running");
    expect(
      (
        await TIMER(
          request(
            {
              action: "start",
              projectVersion: await version(p),
              requestId: randomUUID(),
              startedAt: "2026-01-01",
              employeeId: b.id,
            },
            a,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(400);
    now = new Date(now.getTime() + 1250);
    await change(p, t, s, "stop");
    expect((await change(p, t, s, "stop")).status).toBe(409);
    expect((await (await start(p, t, a, key)).json()).id).toBe(s);
    expect(await db.workSession.count({ where: { taskId: t } })).toBe(1);
  });
  it("excludes paused periods, resumes with a new interval, and retains fractional seconds", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 10555);
    expect((await change(p, t, s, "pause")).status).toBe(200);
    now = new Date(now.getTime() + 60000);
    let row = await time(p, t);
    expect(row.active.state).toBe("paused");
    expect(row.active.originalMilliseconds).toBe(10555);
    expect((await change(p, t, s, "resume")).status).toBe(200);
    now = new Date(now.getTime() + 5445);
    expect((await change(p, t, s, "stop")).status).toBe(200);
    const session = await db.workSession.findUniqueOrThrow({
      where: { id: s },
      include: { intervals: true },
    });
    expect(session.recordedMilliseconds).toBe(16000n);
    expect(session.intervals).toHaveLength(2);
    expect(session.intervals.every((i) => i.endedAt)).toBe(true);
    row = await time(p, t);
    expect(row.totalMilliseconds).toBe(16000);
    expect(row.active).toBeNull();
  });
  it("stops a paused session without adding idle time and aggregates independent sessions", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 5000);
    await change(p, t, s, "pause");
    now = new Date(now.getTime() + 100000);
    await change(p, t, s, "stop");
    const next = await madeSession(p, t);
    now = new Date(now.getTime() + 7000);
    await change(p, t, next, "stop");
    expect((await time(p, t)).totalMilliseconds).toBe(12000);
    expect((await personal()).todayMilliseconds).toBe(12000);
  });
  it("enforces one Running or Paused session across tasks in both API and PostgreSQL", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t),
      otherTask = await task(p, "Second timed task");
    await assign(p, otherTask, { action: "assign", assigneeId: a.id });
    await assign(p, otherTask, { action: "accept" }, a);
    await life(p, otherTask, { action: "start" });
    let conflict = await start(p, otherTask);
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).activeTaskPath).toContain(t);
    await change(p, t, s, "pause");
    conflict = await start(p, otherTask);
    expect(conflict.status).toBe(409);
    await expect(
      db.workSession.create({
        data: {
          taskId: otherTask,
          employeeId: a.id,
          startRequestId: randomUUID(),
          state: "paused",
          startedAt: now,
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.workInterval.create({
        data: {
          workSessionId: s,
          startedAt: now,
          endedAt: new Date(now.getTime() - 1),
        },
      }),
    ).rejects.toThrow();
    await change(p, t, s, "resume");
    await expect(
      db.workInterval.create({ data: { workSessionId: s, startedAt: now } }),
    ).rejects.toThrow();
  });
  it("serializes competing Starts, duplicate pauses and conflicting Stop/Resume calls", async () => {
    const { p, t } = await fixture();
    const starts = await Promise.all([start(p, t), start(p, t)]);
    expect(starts.map((r) => r.status).sort()).toEqual([200, 409]);
    const s = (await db.workSession.findFirstOrThrow({ where: { taskId: t } }))
      .id;
    const v = (await db.workSession.findUniqueOrThrow({ where: { id: s } }))
      .version;
    const pauses = await Promise.all([
      change(p, t, s, "pause", a, v),
      change(p, t, s, "pause", a, v),
    ]);
    expect(pauses.map((r) => r.status).sort()).toEqual([200, 409]);
    const v2 = (await db.workSession.findUniqueOrThrow({ where: { id: s } }))
      .version;
    const race = await Promise.all([
      change(p, t, s, "resume", a, v2),
      change(p, t, s, "stop", a, v2),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.workInterval.count({
        where: { workSessionId: s, endedAt: null },
      }),
    ).toBeLessThanOrEqual(1);
  });
  it("retrieves a continuing timer after refresh/disconnect and isolates another employee", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    const first = await personal();
    now = new Date(now.getTime() + 120000);
    const second = await personal();
    expect(second.active.id).toBe(s);
    expect(
      second.active.originalMilliseconds - first.active.originalMilliseconds,
    ).toBe(120000);
    expect((await personal(b)).active).toBeNull();
    const my = await (await MY_WORK(request(undefined, a))).json();
    expect(my.time.active.id).toBe(s);
  });
  it("splits midnight-spanning active intervals into organization days and applies corrections transparently", async () => {
    now = new Date("2026-10-29T18:29:50Z");
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date("2026-10-29T18:30:10Z");
    await change(p, t, s, "pause");
    now = new Date("2026-10-29T18:30:30Z");
    await change(p, t, s, "resume");
    now = new Date("2026-10-29T18:30:40Z");
    await change(p, t, s, "stop");
    expect((await personal()).todayMilliseconds).toBe(20000);
    expect((await time(p, t)).totalMilliseconds).toBe(30000);
    expect(
      (
        await change(p, t, s, "correct", a, undefined, {
          correctedSeconds: 15,
          reason: "Forgotten final period",
        })
      ).status,
    ).toBe(200);
    expect((await personal()).todayMilliseconds).toBe(5000);
    expect(
      (
        await change(p, t, s, "correct", manager, undefined, {
          correctedSeconds: 5,
          reason: "Manager verified earlier stop",
        })
      ).status,
    ).toBe(200);
    expect((await personal()).todayMilliseconds).toBe(0);
    expect(
      (await db.workSession.findUniqueOrThrow({ where: { id: s } }))
        .recordedMilliseconds,
    ).toBe(30000n);
    expect(await db.timeCorrection.count({ where: { workSessionId: s } })).toBe(
      2,
    );
  });
  it("includes the current-day portion of a still-running session started yesterday", async () => {
    now = new Date("2026-10-29T18:29:00Z");
    const { p, t } = await fixture();
    await madeSession(p, t);
    now = new Date("2026-10-29T18:31:00Z");
    const own = await personal();
    expect(own.active.originalMilliseconds).toBe(120000);
    expect(own.todayMilliseconds).toBe(60000);
  });
  it("submitting work stops the timer in the same transaction and rework uses a new session", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 20000);
    expect((await life(p, t, { action: "submit", note: "Ready" })).status).toBe(
      200,
    );
    const row = await db.workSession.findUniqueOrThrow({ where: { id: s } });
    expect(row).toMatchObject({
      state: "stopped",
      stoppedAt: now,
      recordedMilliseconds: 20000n,
    });
    expect(row.stopReason).toContain("in review");
    const submission = await db.taskSubmission.findFirstOrThrow({
      where: { taskId: t },
    });
    await life(
      p,
      t,
      { action: "changes", submissionId: submission.id, note: "Revise" },
      manager,
    );
    expect((await start(p, t)).status).toBe(409);
    await life(p, t, { action: "resume" });
    expect((await start(p, t)).status).toBe(200);
  });
  it("rolls back both session closure and submission if lifecycle history fails", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 10000);
    await db.$executeRawUnsafe(
      `CREATE FUNCTION m08_reject_submission() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action::text='task_submitted' AND NEW."taskId"='${t.replaceAll("'", "''")}' THEN RAISE EXCEPTION 'intentional disposable rollback check'; END IF; RETURN NEW; END $$`,
    );
    await db.$executeRawUnsafe(
      'CREATE TRIGGER m08_reject_submission BEFORE INSERT ON "adminActivity" FOR EACH ROW EXECUTE FUNCTION m08_reject_submission()',
    );
    try {
      expect(
        (await life(p, t, { action: "submit", note: "Must roll back" })).status,
      ).toBe(503);
      expect(
        (await db.task.findUniqueOrThrow({ where: { id: t } })).status,
      ).toBe("in_progress");
      expect(
        (await db.workSession.findUniqueOrThrow({ where: { id: s } })).state,
      ).toBe("running");
      expect(await db.taskSubmission.count({ where: { taskId: t } })).toBe(0);
      expect(
        await db.adminActivity.count({
          where: { workSessionId: s, action: "work_session_auto_stopped" },
        }),
      ).toBe(0);
      expect(
        await db.workInterval.count({
          where: { workSessionId: s, endedAt: null },
        }),
      ).toBe(1);
    } finally {
      await db.$executeRawUnsafe(
        'DROP TRIGGER m08_reject_submission ON "adminActivity"',
      );
      await db.$executeRawUnsafe("DROP FUNCTION m08_reject_submission()");
    }
  });
  it("reassignment and cancellation preserve time and prevent the former assignee from resuming", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 30000);
    await assign(p, t, {
      action: "assign",
      assigneeId: b.id,
      reason: "Coverage change",
    });
    let row = await db.workSession.findUniqueOrThrow({ where: { id: s } });
    expect(row.state).toBe("stopped");
    expect(row.recordedMilliseconds).toBe(30000n);
    expect((await change(p, t, s, "resume")).status).toBe(403);
    const next = await fixture(),
      s2 = await madeSession(next.p, next.t);
    now = new Date(now.getTime() + 5000);
    expect(
      (
        await TASK_CHANGE(
          request(
            {
              action: "cancel",
              version: await version(next.p),
              reason: "Scope withdrawn",
            },
            manager,
          ),
          ctx(next.p, next.t),
        )
      ).status,
    ).toBe(200);
    row = await db.workSession.findUniqueOrThrow({ where: { id: s2 } });
    expect(row.state).toBe("stopped");
    expect(row.recordedMilliseconds).toBe(5000n);
    expect((await time(next.p, next.t, manager)).sessions).toHaveLength(1);
  });
  it("blocks routine removal/disabling while responsible, and emergency disable closes all time", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    expect(
      (await project(p, { action: "remove_member", userId: a.id })).status,
    ).toBe(409);
    expect(
      (await ACCOUNT(request({ action: "disable" }, admin), ctx(a.id))).status,
    ).toBe(409);
    expect(
      (await db.workSession.findUniqueOrThrow({ where: { id: s } })).state,
    ).toBe("running");
    now = new Date(now.getTime() + 14000);
    expect(
      (
        await ACCOUNT(
          request(
            { action: "emergency-disable", reason: "Security response" },
            admin,
          ),
          ctx(a.id),
        )
      ).status,
    ).toBe(200);
    expect(
      await db.workSession.findUniqueOrThrow({ where: { id: s } }),
    ).toMatchObject({ state: "stopped", recordedMilliseconds: 14000n });
    expect((await change(p, t, s, "stop")).status).toBe(401);
    expect((await TIMES(request(undefined, admin), ctx(p, t))).status).toBe(
      404,
    );
    const event = await db.adminActivity.findFirstOrThrow({
      where: { workSessionId: s, action: "work_session_auto_stopped" },
    });
    expect(event.actorId).toBe(admin.id);
  });
  it("reviewer loss stops recording without losing employee accountability", async () => {
    const { p, t } = await fixture();
    const reviewer = await identity(`reviewer-${sequence}`);
    await project(p, { action: "add_member", userId: reviewer.id });
    await assign(p, t, { action: "reviewer", reviewerId: reviewer.id });
    const s = await madeSession(p, t);
    now = new Date(now.getTime() + 7000);
    await ACCOUNT(
      request(
        { action: "emergency-disable", reason: "Reviewer unavailable" },
        admin,
      ),
      ctx(reviewer.id),
    );
    expect(
      (await db.workSession.findUniqueOrThrow({ where: { id: s } })).state,
    ).toBe("stopped");
    expect(
      (await db.task.findUniqueOrThrow({ where: { id: t } })).assigneeId,
    ).toBe(a.id);
    expect((await start(p, t)).status).toBe(409);
    await assign(p, t, { action: "reviewer", reviewerId: manager.id });
    expect((await start(p, t)).status).toBe(200);
  });
  it("On Hold closes sessions; failed project/milestone closure does not prematurely stop them", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    expect(
      (await project(p, { action: "status", status: "completed" })).status,
    ).toBe(409);
    expect(
      (await db.workSession.findUniqueOrThrow({ where: { id: s } })).state,
    ).toBe("running");
    now = new Date(now.getTime() + 9000);
    expect(
      (await project(p, { action: "status", status: "on_hold" })).status,
    ).toBe(200);
    expect(
      await db.workSession.findUniqueOrThrow({ where: { id: s } }),
    ).toMatchObject({ state: "stopped", recordedMilliseconds: 9000n });
    expect((await start(p, t)).status).toBe(409);
    await project(p, { action: "status", status: "active" });
    expect((await start(p, t)).status).toBe(200);
  });
  it("requires In Progress and accepted eligibility; denies strangers, other employees and forged records", async () => {
    const { p, t } = await fixture(false);
    expect((await start(p, t)).status).toBe(409);
    await life(p, t, { action: "start" });
    const s = await madeSession(p, t);
    expect((await change(p, t, s, "stop", b)).status).toBe(403);
    expect((await start(p, t, b)).status).toBe(403);
    expect((await start(p, t, other)).status).toBe(404);
    expect(
      (
        await TIMER(
          request({ action: "stop", sessionId: s, version: 1 }),
          ctx(p, t),
        )
      ).status,
    ).toBe(401);
    const r = request({ action: "stop", sessionId: s, version: 1 }, a);
    r.headers.set("origin", "https://untrusted.invalid");
    expect((await TIMER(r, ctx(p, t))).status).toBe(403);
    expect(
      (
        await TIMER(
          request(
            {
              action: "pause",
              sessionId: s,
              version: 1,
              recordedMilliseconds: 999999,
            },
            a,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(400);
  });
  it("applies own/Manager corrections with evidence, rejects increases and stale or unauthorized changes", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    expect(
      (
        await change(p, t, s, "correct", a, undefined, {
          correctedSeconds: 0,
          reason: "Too soon",
        })
      ).status,
    ).toBe(409);
    now = new Date(now.getTime() + 20000);
    await change(p, t, s, "stop");
    expect(
      (
        await change(p, t, s, "correct", b, undefined, {
          correctedSeconds: 5,
          reason: "Other employee",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await change(p, t, s, "correct", a, undefined, {
          correctedSeconds: 21,
          reason: "Too much",
        })
      ).status,
    ).toBe(400);
    const v = (await db.workSession.findUniqueOrThrow({ where: { id: s } }))
      .version;
    expect(
      (
        await change(p, t, s, "correct", a, v, {
          correctedSeconds: 10,
          reason: "Forgot to stop",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await change(p, t, s, "correct", a, v, {
          correctedSeconds: 9,
          reason: "Stale",
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await change(p, t, s, "correct", manager, undefined, {
          correctedSeconds: 15,
          reason: "Reviewed adjustment",
        })
      ).status,
    ).toBe(200);
    const data = await time(p, t);
    expect(data.totalMilliseconds).toBe(15000);
    expect(data.sessions[0].originalMilliseconds).toBe(20000);
    expect(data.sessions[0].corrections).toHaveLength(2);
    expect(data.sessions[0].corrections[0].actor.id).toBe(manager.id);
  });
  it("scopes time records and activity to self, designated Manager or read-only Department Head", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 10000);
    await change(p, t, s, "stop");
    await project(p, { action: "add_member", userId: admin.id });
    await project(p, { action: "add_member", userId: other.id });
    for (const who of [b, other, admin]) {
      const data = await time(p, t, who);
      expect(data.sessions).toHaveLength(0);
      expect(data.totalMilliseconds).toBe(0);
      const taskData = await (
        await DETAIL(request(undefined, who), ctx(p, t))
      ).json();
      expect(
        taskData.history.every(
          (h: { workSessionId: string | null }) => !h.workSessionId,
        ),
      ).toBe(true);
      const projectData = await (
        await PROJECT_DETAIL(request(undefined, who), ctx(p))
      ).json();
      expect(
        projectData.history.every(
          (h: { workSessionId: string | null }) => !h.workSessionId,
        ),
      ).toBe(true);
    }
    for (const who of [a, manager, head])
      expect((await time(p, t, who)).sessions).toHaveLength(1);
    for (const who of [other, admin])
      expect(
        (
          await change(p, t, s, "correct", who, undefined, {
            correctedSeconds: 1,
            reason: "Unrelated authority",
          })
        ).status,
      ).toBe(403);
    expect(
      (
        await change(p, t, s, "correct", head, undefined, {
          correctedSeconds: 1,
          reason: "Head is read-only",
        })
      ).status,
    ).toBe(403);
  });
  it("membership revocation denies task time but preserves redacted personal evidence and totals", async () => {
    const { p, t } = await fixture(),
      s = await madeSession(p, t);
    now = new Date(now.getTime() + 6000);
    await assign(p, t, {
      action: "assign",
      assigneeId: b.id,
      reason: "New owner",
    });
    expect(
      (await project(p, { action: "remove_member", userId: a.id })).status,
    ).toBe(200);
    expect((await TIMES(request(undefined, a), ctx(p, t))).status).toBe(404);
    const own = await personal();
    expect(own.todayMilliseconds).toBe(6000);
    expect(own.sessions[0]).toMatchObject({
      id: s,
      taskPath: null,
      taskTitle: "Restricted task",
      canCorrect: false,
    });
    expect((await time(p, t, manager)).sessions[0].employee.id).toBe(a.id);
  });
  it("serializes submission against timer Start so review never retains a running session", async () => {
    const { p, t } = await fixture();
    const result = await Promise.all([
      start(p, t),
      life(p, t, { action: "submit", note: "Concurrent handoff" }),
    ]);
    expect(result[1].status).toBe(200);
    expect([200, 409]).toContain(result[0].status);
    expect((await db.task.findUniqueOrThrow({ where: { id: t } })).status).toBe(
      "in_review",
    );
    expect(
      await db.workSession.count({
        where: { taskId: t, state: { in: ["running", "paused"] } },
      }),
    ).toBe(0);
  });
});

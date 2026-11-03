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
import { POST as TIMER } from "../../src/app/api/projects/[id]/tasks/[taskId]/work-sessions/route";
import { POST as BLOCK } from "../../src/app/api/projects/[id]/tasks/[taskId]/blockers/route";
import { POST as COMMENT } from "../../src/app/api/projects/[id]/tasks/[taskId]/comments/route";
import { GET as ACTIVITY } from "../../src/app/api/projects/[id]/tasks/[taskId]/activity/route";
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
let a: Identity,
  b: Identity,
  manager: Identity,
  other: Identity,
  head: Identity,
  admin: Identity,
  sequence = 0,
  ip = 0;
function request(body?: unknown, who?: Identity, query = "") {
  return new Request(`${origin}/api/activity${query}`, {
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
      name: `M10 ${name}`,
      email: `m10-${name}@control-tower.test`,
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
const project = async (p: string, body: object, who = manager) =>
  PROJECT_CHANGE(request({ version: await version(p), ...body }, who), ctx(p));
const assign = async (p: string, t: string, body: object, who = manager) =>
  ASSIGN(request({ version: await version(p), ...body }, who), ctx(p, t));
const life = async (p: string, t: string, body: object, who = a) =>
  LIFE(request({ version: await version(p), ...body }, who), ctx(p, t));
const comment = async (
  p: string,
  t: string,
  text = "A useful comment",
  who = a,
  requestId = randomUUID(),
) => COMMENT(request({ text, requestId }, who), ctx(p, t));
const activity = async (p: string, t: string, who = a, query = "") =>
  (await ACTIVITY(request(undefined, who, query), ctx(p, t))).json();
const detail = async (p: string, t: string, who = a) =>
  (await DETAIL(request(undefined, who), ctx(p, t))).json();
async function fixture() {
  const made = await PROJECT(
    request(
      { name: "Communication project", targetDate: "2026-12-31" },
      manager,
    ),
  );
  expect(made.status).toBe(201);
  const p = (await made.json()).id as string;
  for (const u of [a, b])
    expect(
      (await project(p, { action: "add_member", userId: u.id })).status,
    ).toBe(200);
  const task = await TASK(
    request({ version: await version(p), title: "Discuss delivery" }, manager),
    ctx(p),
  );
  expect(task.status).toBe(201);
  const t = (await task.json()).id as string;
  return { p, t };
}
async function start(p: string, t: string) {
  expect(
    (await assign(p, t, { action: "assign", assigneeId: a.id })).status,
  ).toBe(200);
  expect((await assign(p, t, { action: "accept" }, a)).status).toBe(200);
  expect((await life(p, t, { action: "start" })).status).toBe(200);
  const r = await TIMER(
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
  expect(r.status).toBe(200);
  return (await r.json()).id as string;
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
});
afterEach(async () => {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
    await stopWorkSessions(tx, manager.id, {}, "Disposable test cleanup");
  });
});
afterAll(async () => {
  await db.$disconnect();
});
describe("task comments and unified activity", () => {
  it("persists an authenticated comment and displays exactly one linked event without raw metadata", async () => {
    const { p, t } = await fixture();
    const text = "First line\n<script>plain text only</script>";
    const response = await comment(p, t, text);
    expect(response.status).toBe(200);
    const id = (await response.json()).id;
    const saved = await db.taskComment.findUniqueOrThrow({ where: { id } });
    expect(saved.authorId).toBe(a.id);
    expect(saved.text).toBe(text);
    const persisted = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
    try {
      expect(
        (await persisted.taskComment.findUniqueOrThrow({ where: { id } })).text,
      ).toBe(text);
    } finally {
      await persisted.$disconnect();
    }
    const feed = await activity(p, t);
    const entries = feed.entries.filter(
      (e: { comment: { id: string } | null }) => e.comment?.id === id,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].actor.id).toBe(a.id);
    expect(entries[0].createdAt).toBe(saved.createdAt.toISOString());
    expect(entries[0]).not.toHaveProperty("details.requestId");
    expect(entries[0]).not.toHaveProperty("actor.email");
    expect(JSON.stringify(feed)).not.toContain(saved.requestId);
    expect(await db.adminActivity.count({ where: { commentId: id } })).toBe(1);
    expect(
      (await detail(p, t)).activity.entries.filter(
        (e: { type: string }) => e.type === "task_commented",
      ),
    ).toHaveLength(1);
  });
  it("rejects invalid, missing-task, cross-project, spoofed and cross-origin requests", async () => {
    const { p, t } = await fixture();
    for (const patch of [
      { text: " " },
      { text: "x".repeat(3001) },
      { authorId: manager.id },
      { createdAt: "2000-01-01" },
      { status: "completed" },
      { requestId: "bad" },
    ])
      expect(
        (
          await COMMENT(
            request({ text: "Valid", requestId: randomUUID(), ...patch }, a),
            ctx(p, t),
          )
        ).status,
      ).toBe(400);
    expect((await comment(p, "missing")).status).toBe(404);
    const second = await fixture();
    expect((await comment(p, second.t)).status).toBe(404);
    const forged = request({ text: "Text", requestId: randomUUID() }, a);
    forged.headers.set("origin", "https://untrusted.invalid");
    expect((await COMMENT(forged, ctx(p, t))).status).toBe(403);
    expect(await db.taskComment.count({ where: { taskId: t } })).toBe(0);
  });
  it("replays retried/concurrent comments once and rejects reused keys for different content or tasks", async () => {
    const { p, t } = await fixture(),
      key = randomUUID();
    const responses = await Promise.all([
      comment(p, t, "One comment", a, key),
      comment(p, t, "One comment", a, key),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    const ids = await Promise.all(responses.map((r) => r.json()));
    expect(ids[0].id).toBe(ids[1].id);
    expect((await comment(p, t, "One comment", a, key)).status).toBe(200);
    expect((await comment(p, t, "Changed", a, key)).status).toBe(409);
    const second = await fixture();
    expect(
      (await comment(second.p, second.t, "One comment", a, key)).status,
    ).toBe(409);
    expect(await db.taskComment.count({ where: { taskId: t } })).toBe(1);
    expect(
      await db.adminActivity.count({
        where: { taskId: t, action: "task_commented" },
      }),
    ).toBe(1);
    expect((await comment(p, t, "Another author", b, key)).status).toBe(200);
  });
  it("enforces project participation, Department Head read-only access and Administrator separation", async () => {
    const { p, t } = await fixture();
    await comment(p, t);
    expect(
      (
        await COMMENT(
          request({ text: "Text", requestId: randomUUID() }),
          ctx(p, t),
        )
      ).status,
    ).toBe(401);
    expect((await ACTIVITY(request(), ctx(p, t))).status).toBe(401);
    for (const who of [other, admin]) {
      expect((await comment(p, t, "No", who)).status).toBe(404);
      expect((await ACTIVITY(request(undefined, who), ctx(p, t))).status).toBe(
        404,
      );
    }
    expect((await ACTIVITY(request(undefined, head), ctx(p, t))).status).toBe(
      200,
    );
    expect((await activity(p, t, head)).canComment).toBe(false);
    expect((await comment(p, t, "No", head)).status).toBe(403);
    await project(p, { action: "add_member", userId: admin.id });
    expect((await ACTIVITY(request(undefined, admin), ctx(p, t))).status).toBe(
      200,
    );
    expect((await comment(p, t, "No", admin)).status).toBe(403);
    expect((await comment(p, t, "Manager note", manager)).status).toBe(200);
    expect((await comment(p, t, "Member note", b)).status).toBe(200);
  });
  it("rechecks existing-session membership, role and disabled status while preserving historical authors", async () => {
    const { p, t } = await fixture();
    await comment(p, t, "Retained author", b);
    expect(
      (await project(p, { action: "remove_member", userId: b.id })).status,
    ).toBe(200);
    expect((await comment(p, t, "No", b)).status).toBe(404);
    expect((await ACTIVITY(request(undefined, b), ctx(p, t))).status).toBe(404);
    await project(p, { action: "add_member", userId: b.id });
    expect(
      (await ROLE(request({ role: "department_head" }, admin), ctx(b.id)))
        .status,
    ).toBe(200);
    expect((await comment(p, t, "No", b)).status).toBe(403);
    expect(
      (await ACCOUNT(request({ action: "disable" }, admin), ctx(b.id))).status,
    ).toBe(200);
    expect((await comment(p, t, "No", b)).status).toBe(401);
    expect((await ACTIVITY(request(undefined, b), ctx(p, t))).status).toBe(401);
    const entry = (await activity(p, t)).entries.find(
      (e: { type: string }) => e.type === "task_commented",
    );
    expect(entry.actor.id).toBe(b.id);
    expect(entry.actor.name).toBe(`M10 b-${sequence}`);
  });
  it("does not change workflow, revision, active/paused timers or blocked responsibility", async () => {
    const { p, t } = await fixture(),
      s = await start(p, t);
    const taskBefore = await db.task.findUniqueOrThrow({ where: { id: t } }),
      pBefore = await db.project.findUniqueOrThrow({ where: { id: p } }),
      timerBefore = await db.workSession.findUniqueOrThrow({
        where: { id: s },
      });
    expect((await comment(p, t)).status).toBe(200);
    expect(await db.task.findUniqueOrThrow({ where: { id: t } })).toEqual(
      taskBefore,
    );
    expect(await db.project.findUniqueOrThrow({ where: { id: p } })).toEqual(
      pBefore,
    );
    expect(
      await db.workSession.findUniqueOrThrow({ where: { id: s } }),
    ).toEqual(timerBefore);
    expect(
      (
        await TIMER(
          request(
            { action: "pause", sessionId: s, version: timerBefore.version },
            a,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    const paused = await db.workSession.findUniqueOrThrow({ where: { id: s } });
    await comment(p, t, "Paused discussion");
    expect(
      await db.workSession.findUniqueOrThrow({ where: { id: s } }),
    ).toEqual(paused);
    expect(
      (
        await BLOCK(
          request(
            {
              action: "report",
              version: await version(p),
              type: "other",
              reason: "Need information",
              resolverId: b.id,
            },
            a,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    const blocked = await detail(p, t);
    await comment(p, t, "Discuss the blocker");
    const after = await detail(p, t);
    expect(after.task).toEqual(blocked.task);
    expect(after.task.actionOwner.id).toBe(b.id);
    expect(after.time.active).toBeNull();
    expect(await db.workSession.count({ where: { taskId: t } })).toBe(1);
  });
  it("keeps comments through reassignment and presents assignment events separately", async () => {
    const { p, t } = await fixture();
    await comment(p, t, "Original participant");
    await assign(p, t, { action: "assign", assigneeId: a.id });
    await assign(p, t, { action: "accept" }, a);
    await assign(p, t, { action: "assign", assigneeId: b.id });
    const feed = await activity(p, t, b);
    expect(
      feed.entries.filter((e: { type: string }) => e.type === "task_commented"),
    ).toHaveLength(1);
    expect(
      feed.entries.find((e: { type: string }) => e.type === "task_reassigned")
        .description,
    ).toContain(`M10 a-${sequence} to M10 b-${sequence}`);
    expect(
      (await activity(p, t, b, "?filter=workflow")).entries.every(
        (e: { type: string }) => e.type !== "task_commented",
      ),
    ).toBe(true);
    expect((await activity(p, t, b, "?filter=comments")).entries).toHaveLength(
      1,
    );
  });
  it("reuses submission, review, blocker and time events once, with original content and time privacy", async () => {
    const { p, t } = await fixture(),
      s = await start(p, t);
    expect(
      (
        await TIMER(
          request({ action: "stop", sessionId: s, version: 1 }, a),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    await life(p, t, {
      action: "progress",
      note: "Progress from stored history",
    });
    await life(p, t, {
      action: "submit",
      note: "Original deliverable",
      deliverableUrl: "https://example.invalid/evidence",
    });
    const submitted = await db.taskSubmission.findFirstOrThrow({
      where: { taskId: t },
    });
    await life(
      p,
      t,
      {
        action: "changes",
        submissionId: submitted.id,
        note: "Include the missing evidence",
      },
      manager,
    );
    await life(p, t, { action: "resume" });
    const block = await BLOCK(
      request(
        {
          action: "report",
          version: await version(p),
          type: "information",
          reason: "Need drawing",
          resolverId: b.id,
        },
        a,
      ),
      ctx(p, t),
    );
    expect(block.status).toBe(200);
    const blockerId = (await block.json()).id;
    expect(
      (
        await BLOCK(
          request(
            {
              action: "resolve",
              version: await version(p),
              blockerId,
              note: "Drawing provided",
            },
            b,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    await comment(p, t, "Discussed the evidence");
    const feed = await activity(p, t, manager);
    const source = await db.adminActivity.findMany({
      where: { taskId: t },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(feed.entries.map((e: { id: string }) => e.id)).toEqual(
      source.map((r) => r.id),
    );
    for (const action of [
      "task_submitted",
      "task_changes_requested",
      "blocker_reported",
      "blocker_resolved",
      "work_session_started",
      "work_session_stopped",
      "task_commented",
    ])
      expect(
        feed.entries.filter((e: { type: string }) => e.type === action),
      ).toHaveLength(1);
    expect(
      feed.entries.find(
        (e: { type: string }) => e.type === "task_changes_requested",
      ).details,
    ).toContain("Include the missing evidence");
    expect(
      feed.entries.find((e: { type: string }) => e.type === "task_submitted")
        .details,
    ).toContain("Original deliverable");
    expect((await activity(p, t, b, "?filter=work")).entries).toEqual([]);
    expect((await activity(p, t, head, "?filter=work")).entries).toHaveLength(
      2,
    );
    expect((await activity(p, t, a, "?filter=work")).entries).toHaveLength(2);
    await project(p, { action: "add_member", userId: admin.id });
    expect((await activity(p, t, admin, "?filter=work")).entries).toEqual([]);
  });
  it("orders equal timestamps deterministically and paginates without duplicates or unbounded responses", async () => {
    const { p, t } = await fixture();
    for (let i = 0; i < 27; i++)
      expect((await comment(p, t, `Comment ${i}`)).status).toBe(200);
    const same = new Date("2026-11-01T05:30:00.123Z");
    await db.adminActivity.updateMany({
      where: { taskId: t },
      data: { createdAt: same },
    });
    const first = await activity(p, t),
      second = await activity(p, t, a, "?page=2");
    expect(first.entries).toHaveLength(25);
    expect(second.entries).toHaveLength(3);
    expect(second.hasNext).toBe(false);
    const rows = [...first.entries, ...second.entries];
    expect(new Set(rows.map((e) => e.id)).size).toBe(28);
    expect(rows.map((e) => e.id)).toEqual([...rows.map((e) => e.id)].sort());
    expect(rows.every((e) => e.createdAt === same.toISOString())).toBe(true);
    expect(
      (await activity(p, t, a, "?filter=comments&page=last")).entries,
    ).toHaveLength(2);
    expect((await activity(p, t, a, "?page=99999")).page).toBe(2);
    expect((await activity(p, t, a, "?filter=bad&page=bad")).filter).toBe(
      "all",
    );
    await comment(p, t, "Newest comment");
    const latest = await activity(p, t, a, "?page=last");
    expect(latest.entries.at(-1).comment.text).toBe("Newest comment");
  });
  it("rolls comment and activity back together if history cannot be written", async () => {
    const { p, t } = await fixture();
    await db.$executeRawUnsafe(
      `CREATE FUNCTION m10_reject_comment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action::text='task_commented' AND NEW."taskId"='${t.replaceAll("'", "''")}' THEN RAISE EXCEPTION 'intentional disposable rollback check'; END IF; RETURN NEW; END $$`,
    );
    await db.$executeRawUnsafe(
      'CREATE TRIGGER m10_reject_comment BEFORE INSERT ON "adminActivity" FOR EACH ROW EXECUTE FUNCTION m10_reject_comment()',
    );
    try {
      expect((await comment(p, t)).status).toBe(503);
      expect(await db.taskComment.count({ where: { taskId: t } })).toBe(0);
      expect(
        await db.adminActivity.count({
          where: { taskId: t, action: "task_commented" },
        }),
      ).toBe(0);
    } finally {
      await db.$executeRawUnsafe(
        'DROP TRIGGER m10_reject_comment ON "adminActivity"',
      );
      await db.$executeRawUnsafe("DROP FUNCTION m10_reject_comment()");
    }
  });
  it("retains comments but rejects new communication on closed work", async () => {
    const { p, t } = await fixture();
    await comment(p, t);
    expect(
      (
        await TASK_CHANGE(
          request(
            {
              action: "cancel",
              version: await version(p),
              reason: "Scope withdrawn",
            },
            manager,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    expect((await comment(p, t, "Too late")).status).toBe(409);
    expect((await activity(p, t)).canComment).toBe(false);
    expect((await activity(p, t, a, "?filter=comments")).entries).toHaveLength(
      1,
    );
    expect(
      (await project(p, { action: "status", status: "cancelled" })).status,
    ).toBe(200);
    expect((await comment(p, t, "Still too late")).status).toBe(409);
  });
  it("serializes a comment against membership removal without retaining stale access", async () => {
    const { p, t } = await fixture();
    const results = await Promise.all([
      comment(p, t, "Before revocation", b),
      project(p, { action: "remove_member", userId: b.id }),
    ]);
    expect(results[1].status).toBe(200);
    expect([200, 404]).toContain(results[0].status);
    expect((await comment(p, t, "After revocation", b)).status).toBe(404);
    expect((await ACTIVITY(request(undefined, b), ctx(p, t))).status).toBe(404);
    expect(await db.taskComment.count({ where: { taskId: t } })).toBe(
      results[0].status === 200 ? 1 : 0,
    );
  });
});

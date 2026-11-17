import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createAuth } from "../../src/lib/auth-config";
import {
  generateDeadlineReminders,
  reminderKey,
} from "../../src/lib/deadline-reminders";
import { createNotifications } from "../../src/lib/notifications";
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
import { GET as DETAIL } from "../../src/app/api/projects/[id]/tasks/[taskId]/route";
import { POST as ASSIGN } from "../../src/app/api/projects/[id]/tasks/[taskId]/assignment/route";
import { POST as LIFE } from "../../src/app/api/projects/[id]/tasks/[taskId]/lifecycle/route";
import { POST as BLOCK } from "../../src/app/api/projects/[id]/tasks/[taskId]/blockers/route";
import { POST as ACCOUNT } from "../../src/app/api/users/[id]/route";
import {
  GET as INBOX,
  POST as INBOX_CHANGE,
} from "../../src/app/api/notifications/route";
import { GET as COUNT } from "../../src/app/api/notifications/count/route";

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
  manager2: Identity,
  head: Identity,
  admin: Identity,
  a: Identity,
  b: Identity,
  c: Identity,
  sequence = 0,
  ip = 0;

function request(body?: unknown, who?: Identity, url = "/api/notifications") {
  return new Request(`${origin}${url}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: who?.cookie ?? "",
      "x-real-ip": `198.18.${Math.floor(ip / 250)}.${(++ip % 250) + 1}`,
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
      name: `M13 ${name}`,
      email: `m13-${name}@control-tower.test`,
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
const ok = async (response: Response | Promise<Response>, status = 200) => {
  const r = await response;
  if (r.status !== status) throw new Error(`${r.status}: ${await r.text()}`);
  return r;
};
const notes = (recipientId: string, taskId?: string) =>
  db.notification.findMany({
    where: { recipientId, ...(taskId ? { taskId } : {}) },
    orderBy: { createdAt: "asc" },
  });
const types = async (recipientId: string, taskId?: string) =>
  (await notes(recipientId, taskId)).map((n) => n.type);
const submissionId = async (t: string) =>
  (
    await db.taskSubmission.findFirstOrThrow({
      where: { taskId: t, decision: null, invalidatedAt: null },
      orderBy: { createdAt: "desc" },
    })
  ).id;

async function fixture(name = "Notification project") {
  const r = await ok(
    PROJECT(
      request({ name, targetDate: "2026-12-31" }, manager, "/api/projects"),
    ),
    201,
  );
  const p = (await r.json()).id as string;
  for (const u of [a, b, c])
    await ok(project(p, { action: "add_member", userId: u.id }));
  const made = await ok(
    TASK(
      request(
        { version: await version(p), title: `Brief ${++sequence}` },
        manager,
      ),
      ctx(p),
    ),
    201,
  );
  return { p, t: (await made.json()).id as string };
}
/** Accepted, In Progress task with A as assignee and B as reviewer. */
async function started() {
  const f = await fixture();
  await ok(
    assign(f.p, f.t, { action: "assign", assigneeId: a.id, reviewerId: b.id }),
  );
  await ok(assign(f.p, f.t, { action: "accept" }, a));
  await ok(life(f.p, f.t, { action: "start" }));
  return f;
}

beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  manager2 = await identity("manager2", "manager");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
beforeEach(async () => {
  a = await identity(`a-${++sequence}`);
  b = await identity(`b-${sequence}`);
  c = await identity(`c-${sequence}`);
});
afterAll(async () => {
  await db.$disconnect();
});

describe("workflow notifications", () => {
  it("notifies the new assignee on assignment and the next assignee on reassignment, never the acting Manager", async () => {
    const { p, t } = await fixture();
    await ok(assign(p, t, { action: "assign", assigneeId: a.id }));
    expect(await types(a.id, t)).toEqual(["task_assigned"]);
    const [n] = await notes(a.id, t);
    expect(n.projectId).toBe(p);
    expect(n.title).toBe("New task assigned");
    expect(n.message).toContain("Notification project");
    await ok(assign(p, t, { action: "assign", assigneeId: c.id }));
    expect(await types(c.id, t)).toEqual(["task_reassigned"]);
    expect(await types(manager.id, t)).toEqual([]);
  });

  it("routes a rejected assignment to the project Manager", async () => {
    const { p, t } = await fixture();
    await ok(assign(p, t, { action: "assign", assigneeId: a.id }));
    await ok(assign(p, t, { action: "reject", reason: "On leave" }, a));
    expect(await types(manager.id, t)).toEqual(["assignment_rejected"]);
    // Accepting is not notified (it is the recipient's own decision).
    expect(await types(a.id, t)).toEqual(["task_assigned"]);
  });

  it("notifies the reviewer on submission and the accountable employee on changes and approval", async () => {
    const { p, t } = await started();
    await ok(life(p, t, { action: "submit", note: "Draft ready" }));
    expect(await types(b.id, t)).toEqual(["work_submitted"]);
    await ok(
      life(
        p,
        t,
        { action: "changes", submissionId: await submissionId(t), note: "Fix" },
        b,
      ),
    );
    await ok(life(p, t, { action: "resume" }));
    await ok(life(p, t, { action: "submit", note: "Fixed" }));
    await ok(
      life(p, t, { action: "approve", submissionId: await submissionId(t) }, b),
    );
    expect(await types(a.id, t)).toEqual([
      "task_assigned",
      "changes_requested",
      "submission_approved",
    ]);
    expect(await types(b.id, t)).toEqual(["work_submitted", "work_submitted"]);
    // Start/resume/progress produce no notifications for anyone.
    expect(await types(manager.id, t)).toEqual([]);
  });

  it("notifies the named resolver, a replacement resolver and then the assignee on resolution", async () => {
    const { p, t } = await started();
    const r = await ok(
      block(p, t, {
        action: "report",
        type: "information",
        reason: "Need approved drawing",
        resolverId: c.id,
      }),
    );
    const blockerId = (await r.json()).id;
    expect(await types(c.id, t)).toEqual(["blocker_reported"]);
    await ok(
      block(
        p,
        t,
        {
          action: "reassign",
          blockerId,
          resolverId: b.id,
          reason: "C is travelling",
        },
        manager,
      ),
    );
    expect(await types(b.id, t)).toEqual(["blocker_resolver_changed"]);
    await ok(
      block(p, t, { action: "resolve", blockerId, note: "Drawing sent" }, b),
    );
    expect(await types(a.id, t)).toEqual(["task_assigned", "blocker_resolved"]);
  });

  it("asks the designated Manager to resolve responsibilities after an emergency disable", async () => {
    const { t } = await started();
    await ok(
      ACCOUNT(
        request(
          { action: "emergency-disable", reason: "Security incident" },
          admin,
          `/api/users/${b.id}`,
        ),
        ctx(b.id),
      ),
    );
    const sent = await notes(manager.id, t);
    expect(sent.map((n) => n.type)).toEqual(["management_resolution"]);
    expect(sent[0].message).toContain("reviewer");
    // The disabled reviewer receives nothing further.
    expect(await types(b.id, t)).toEqual([]);
  });

  it("notifies the incoming Manager on a project transfer", async () => {
    const { p } = await fixture();
    await ok(project(p, { action: "transfer", managerId: manager2.id }, head));
    const sent = await db.notification.findMany({
      where: { recipientId: manager2.id, projectId: p },
    });
    expect(sent.map((n) => n.type)).toEqual(["project_manager_transferred"]);
    expect(sent[0].taskId).toBeNull();
  });
});

describe("transactional reliability and deduplication", () => {
  it("creates no notification when the workflow mutation fails", async () => {
    const { p, t } = await fixture();
    const stale = (await version(p)) - 1;
    const r = await ASSIGN(
      request({ version: stale, action: "assign", assigneeId: a.id }, manager),
      ctx(p, t),
    );
    expect(r.status).toBe(409);
    expect(await types(a.id, t)).toEqual([]);
  });

  it("rolls the workflow back when the notification cannot be stored", async () => {
    const { p, t } = await fixture();
    await db.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION m13_reject_notification() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'notification store unavailable'; END; $$`);
    await db.$executeRawUnsafe(`
      CREATE TRIGGER m13_reject BEFORE INSERT ON "notification"
      FOR EACH ROW WHEN (NEW."taskId" = '${t}') EXECUTE FUNCTION m13_reject_notification()`);
    try {
      const r = await assign(p, t, { action: "assign", assigneeId: a.id });
      // Any storage failure fails the whole request (the API reports 503).
      expect(r.status).toBeGreaterThanOrEqual(500);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER m13_reject ON "notification"`);
      await db.$executeRawUnsafe(`DROP FUNCTION m13_reject_notification()`);
    }
    const task = await db.task.findUniqueOrThrow({ where: { id: t } });
    expect(task.assigneeId).toBeNull();
    expect(
      await db.adminActivity.count({
        where: { taskId: t, action: "task_assigned" },
      }),
    ).toBe(0);
    expect(await types(a.id, t)).toEqual([]);
  });

  it("ignores a replayed request and collapses duplicate and concurrent writes", async () => {
    const { p, t } = await fixture();
    const v = await version(p);
    const body = { version: v, action: "assign", assigneeId: a.id };
    await ok(ASSIGN(request(body, manager), ctx(p, t)));
    expect((await ASSIGN(request(body, manager), ctx(p, t))).status).toBe(409);
    expect(await types(a.id, t)).toEqual(["task_assigned"]);
    const row = {
      recipientId: a.id,
      type: "task_assigned" as const,
      title: "x",
      message: "y",
      projectId: p,
      taskId: t,
      dedupeKey: `m13-race-${t}`,
    };
    const counts = await Promise.all(
      Array.from({ length: 5 }, () => createNotifications(db, [row])),
    );
    expect(counts.reduce((x, y) => x + y, 0)).toBe(1);
    expect(
      await db.notification.count({ where: { dedupeKey: row.dedupeKey } }),
    ).toBe(1);
  });
});

describe("inbox access", () => {
  it("lists only the signed-in user's notifications, newest first, with read state changes", async () => {
    const { p, t } = await fixture();
    await ok(assign(p, t, { action: "assign", assigneeId: a.id }));
    const second = await fixture("Second project");
    await ok(
      assign(second.p, second.t, { action: "assign", assigneeId: a.id }),
    );
    const inbox = await (await INBOX(request(undefined, a))).json();
    expect(inbox.total).toBe(2);
    expect(inbox.unread).toBe(2);
    expect(inbox.notifications[0].context).toBe("Second project");
    expect(inbox.notifications[0].href).toBe(
      `/projects/${second.p}/tasks/${second.t}`,
    );
    const id = inbox.notifications[1].id;
    expect((await (await INBOX(request(undefined, b))).json()).total).toBe(0);
    await ok(INBOX_CHANGE(request({ action: "read", id }, a)));
    expect((await (await COUNT(request(undefined, a))).json()).unread).toBe(1);
    const unreadOnly = await (
      await INBOX(request(undefined, a, "/api/notifications?filter=unread"))
    ).json();
    expect(
      unreadOnly.notifications.map((n: { id: string }) => n.id),
    ).not.toContain(id);
    await ok(INBOX_CHANGE(request({ action: "unread", id }, a)));
    expect((await (await COUNT(request(undefined, a))).json()).unread).toBe(2);
    await ok(INBOX_CHANGE(request({ action: "read_all" }, a)));
    expect((await (await COUNT(request(undefined, a))).json()).unread).toBe(0);
    // Reading changes no workflow record.
    const task = await db.task.findUniqueOrThrow({ where: { id: t } });
    expect(task.assignmentStatus).toBe("pending_acceptance");
  });

  it("rejects direct changes to another user's notification and hides other inboxes from Administrators and Department Heads", async () => {
    const { p, t } = await fixture();
    await ok(assign(p, t, { action: "assign", assigneeId: a.id }));
    const [n] = await notes(a.id, t);
    for (const who of [b, admin, head, manager]) {
      const r = await INBOX_CHANGE(request({ action: "read", id: n.id }, who));
      expect(r.status).toBe(404);
      const own = await (await INBOX(request(undefined, who))).json();
      expect(own.notifications.some((x: { id: string }) => x.id === n.id)).toBe(
        false,
      );
    }
    expect(
      (await db.notification.findUniqueOrThrow({ where: { id: n.id } })).readAt,
    ).toBeNull();
    expect((await INBOX(request(undefined))).status).toBe(401);
    expect((await INBOX_CHANGE(request({ action: "read_all" }))).status).toBe(
      401,
    );
    const cross = await INBOX_CHANGE(
      new Request(`${origin}/api/notifications`, {
        method: "POST",
        headers: {
          origin: "https://attacker.example",
          "content-type": "application/json",
          cookie: a.cookie,
        },
        body: JSON.stringify({ action: "read_all" }),
      }),
    );
    expect(cross.status).toBe(403);
  });

  it("hides details and links after project access is revoked, and refuses disabled accounts", async () => {
    const { p, t } = await fixture();
    await ok(assign(p, t, { action: "assign", assigneeId: c.id }));
    await ok(assign(p, t, { action: "reject", reason: "Wrong team" }, c));
    await ok(assign(p, t, { action: "return" }));
    await ok(project(p, { action: "remove_member", userId: c.id }));
    const inbox = await (await INBOX(request(undefined, c))).json();
    const item = inbox.notifications[0];
    expect(item.available).toBe(false);
    expect(item.href).toBeNull();
    expect(JSON.stringify(item)).not.toContain("Brief");
    expect(JSON.stringify(item)).not.toContain("Notification project");
    expect(
      (await DETAIL(request(undefined, c, "/api"), ctx(p, t))).status,
    ).toBe(404);
    await ok(
      ACCOUNT(
        request({ action: "disable" }, admin, `/api/users/${a.id}`),
        ctx(a.id),
      ),
    );
    expect((await INBOX(request(undefined, a))).status).toBe(401);
    expect((await COUNT(request(undefined, a))).status).toBe(401);
  });
});

describe("deadline reminders", () => {
  // 18:31 UTC on 16 Nov is 00:01 on 17 Nov in Asia/Kolkata.
  const now = new Date("2026-11-16T18:31:00Z");
  const due = (days: number) => {
    const d = new Date("2026-11-17T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d;
  };
  async function dueTask(days: number, status?: "completed" | "cancelled") {
    // Cancelled work is unassigned by rule, so it starts from a fresh task.
    const f = status === "cancelled" ? await fixture() : await started();
    await db.task.update({
      where: { id: f.t },
      data: {
        dueDate: due(days),
        ...(status === "completed"
          ? { status, completedAt: new Date() }
          : status === "cancelled"
            ? { status, cancellationReason: "No longer needed" }
            : {}),
      },
    });
    return f;
  }

  it("uses organization calendar boundaries and excludes terminal work", async () => {
    expect((await generateDeadlineReminders(db, now)).date).toBe("2026-11-17");
    const cases = {
      today: await dueTask(0),
      edge: await dueTask(2),
      later: await dueTask(3),
      late: await dueTask(-1),
      stale: await dueTask(-8),
      done: await dueTask(1, "completed"),
      dropped: await dueTask(-1, "cancelled"),
    };
    await generateDeadlineReminders(db, now);
    const got = async (k: keyof typeof cases) =>
      (await notes(a.id, cases[k].t))
        .filter((n) => n.type.startsWith("deadline"))
        .map((n) => n.title);
    expect(await got("today")).toEqual(["Task due today"]);
    expect(await got("edge")).toEqual(["Task due soon"]);
    expect(await got("later")).toEqual([]);
    expect(await got("late")).toEqual(["Task overdue"]);
    expect(await got("stale")).toEqual([]);
    expect(await got("done")).toEqual([]);
    expect(
      await db.notification.count({
        where: {
          taskId: { in: [cases.done.t, cases.dropped.t] },
          type: { in: ["deadline_due_soon", "deadline_overdue"] },
        },
      }),
    ).toBe(0);
    const [soon] = (await notes(a.id, cases.edge.t)).filter(
      (n) => n.type === "deadline_due_soon",
    );
    expect(soon.message).toContain("The next action is yours.");
  });

  it("is idempotent under repeated and concurrent runs and re-arms when the deadline changes", async () => {
    const { t } = await dueTask(1);
    await Promise.all([
      generateDeadlineReminders(db, now),
      generateDeadlineReminders(db, now),
      generateDeadlineReminders(db, now),
    ]);
    await generateDeadlineReminders(db, now);
    const reminders = async () =>
      (await notes(a.id, t)).filter((n) => n.type.startsWith("deadline"));
    expect(await reminders()).toHaveLength(1);
    // Next day it is still Due Soon for the same deadline: no repeat.
    await generateDeadlineReminders(db, new Date("2026-11-17T18:31:00Z"));
    expect(await reminders()).toHaveLength(1);
    // Overdue is sent once, not daily.
    for (const day of ["2026-11-18T18:31:00Z", "2026-11-19T18:31:00Z"])
      await generateDeadlineReminders(db, new Date(day));
    expect((await reminders()).map((n) => n.type)).toEqual([
      "deadline_due_soon",
      "deadline_overdue",
    ]);
    // A moved deadline earns a fresh reminder for the new date.
    await db.task.update({ where: { id: t }, data: { dueDate: due(2) } });
    await generateDeadlineReminders(db, now);
    expect(await reminders()).toHaveLength(3);
    expect(
      await db.notification.count({
        where: {
          dedupeKey: reminderKey("due_soon", t, "2026-11-19", a.id),
        },
      }),
    ).toBe(1);
  });

  it("sends the action reminder to the reviewer and a visibility reminder to the assignee during review", async () => {
    const { p, t } = await dueTask(1);
    await ok(life(p, t, { action: "submit", note: "Ready" }));
    await generateDeadlineReminders(db, now);
    const [reviewer] = (await notes(b.id, t)).filter(
      (n) => n.type === "deadline_due_soon",
    );
    const [assignee] = (await notes(a.id, t)).filter(
      (n) => n.type === "deadline_due_soon",
    );
    expect(reviewer.message).toContain("waiting for your review");
    expect(assignee.message).toContain("The next action is with the reviewer");
    expect(assignee.message).not.toContain("yours");
  });

  it("routes reminders for rejected work to the project Manager", async () => {
    const { p, t } = await fixture();
    await ok(assign(p, t, { action: "assign", assigneeId: a.id }));
    await ok(assign(p, t, { action: "reject", reason: "Busy" }, a));
    await db.task.update({ where: { id: t }, data: { dueDate: due(-1) } });
    await generateDeadlineReminders(db, now);
    const sent = (await notes(manager.id, t)).filter(
      (n) => n.type === "deadline_overdue",
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].message).toContain("needs a Manager decision");
    expect(
      (await notes(a.id, t)).filter((n) => n.type.startsWith("deadline")),
    ).toHaveLength(0);
  });
});

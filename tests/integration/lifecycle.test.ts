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
import { POST as LIFE } from "../../src/app/api/projects/[id]/tasks/[taskId]/lifecycle/route";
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
});
const auth = createAuth(db),
  password = randomBytes(24).toString("hex");
type Identity = { id: string; cookie: string };
let manager: Identity,
  a: Identity,
  b: Identity,
  other: Identity,
  head: Identity,
  admin: Identity,
  ip = 1;
const ctx = (id: string, taskId?: string) => ({
  params: Promise.resolve({ id, taskId: taskId! }),
});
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
async function identity(name: string, role = "employee"): Promise<Identity> {
  const made = await auth.api.createUser({
    body: {
      name: `M07 ${name}`,
      email: `m07-${name}@control-tower.test`,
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
async function project(p: string, data: object, who = manager) {
  return PROJECT_UPDATE(
    request({ version: await version(p), ...data }, who),
    ctx(p),
  );
}
async function task(
  p: string,
  title = "Lifecycle task",
  parentTaskId?: string,
  milestoneId?: string,
) {
  const r = await TASK(
    request(
      { version: await version(p), title, parentTaskId, milestoneId },
      manager,
    ),
    ctx(p),
  );
  expect(r.status).toBe(201);
  return (await r.json()).id as string;
}
async function assign(
  p: string,
  t: string,
  data: object,
  who = manager,
  v?: number,
) {
  return ASSIGN(
    request({ version: v ?? (await version(p)), ...data }, who),
    ctx(p, t),
  );
}
async function life(p: string, t: string, data: object, who = a, v?: number) {
  return LIFE(
    request({ version: v ?? (await version(p)), ...data }, who),
    ctx(p, t),
  );
}
async function view(p: string, t: string, who = manager) {
  return DETAIL(request(undefined, who), ctx(p, t));
}
async function fixture(accepted = true) {
  const r = await PROJECT(
    request({ name: "Lifecycle project", targetDate: "2026-12-31" }, manager),
  );
  expect(r.status).toBe(201);
  const p = (await r.json()).id as string;
  for (const u of [a, b])
    expect(
      (await project(p, { action: "add_member", userId: u.id })).status,
    ).toBe(200);
  const t = await task(p);
  if (accepted) {
    expect(
      (await assign(p, t, { action: "assign", assigneeId: a.id })).status,
    ).toBe(200);
    expect((await assign(p, t, { action: "accept" }, a)).status).toBe(200);
  }
  return { p, t };
}
async function submit(
  p: string,
  t: string,
  note = "Completed first draft",
  who = a,
) {
  expect(
    (
      await life(
        p,
        t,
        {
          action: "submit",
          note,
          deliverableUrl: "https://example.invalid/deliverable",
        },
        who,
      )
    ).status,
  ).toBe(200);
  return (await (await view(p, t)).json()).currentSubmissionId as string;
}
async function finish(p: string, t: string) {
  expect((await life(p, t, { action: "start" })).status).toBe(200);
  const submissionId = await submit(p, t);
  expect(
    (await life(p, t, { action: "approve", submissionId }, manager)).status,
  ).toBe(200);
}
beforeAll(async () => {
  state.db = db;
  state.auth = auth;
  manager = await identity("manager", "manager");
  a = await identity("a");
  b = await identity("b");
  other = await identity("other", "manager");
  head = await identity("head", "department_head");
  admin = await identity("admin", "administrator");
});
afterAll(async () => {
  await db.$disconnect();
});
describe("task execution, progress and review", () => {
  it("starts only an accepted assignment and records an event without any work-time tables", async () => {
    const { p, t } = await fixture(false);
    expect((await life(p, t, { action: "start" })).status).toBe(409);
    await assign(p, t, { action: "assign", assigneeId: a.id });
    expect((await life(p, t, { action: "start" })).status).toBe(409);
    await assign(p, t, { action: "reject", reason: "Unavailable" }, a);
    expect((await life(p, t, { action: "start" })).status).toBe(409);
    await assign(p, t, { action: "assign", assigneeId: a.id });
    await assign(p, t, { action: "accept" }, a);
    expect((await life(p, t, { action: "start" })).status).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task.status).toBe("in_progress");
    expect(data.task.actionOwner.id).toBe(a.id);
    expect(data.history[0]).toMatchObject({
      action: "task_started",
      actorId: a.id,
    });
    const tables = await db.$queryRaw<
      { table_name: string }[]
    >`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`;
    expect(
      tables.some((t) =>
        /work.?session|time.?record|timer/i.test(t.table_name),
      ),
    ).toBe(false);
    expect((await life(p, t, { action: "start" })).status).toBe(409);
  });
  it("persists immutable attributed progress in the existing authorized history", async () => {
    const { p, t } = await fixture();
    expect(
      (await life(p, t, { action: "progress", note: "Early" })).status,
    ).toBe(409);
    await life(p, t, { action: "start" });
    expect(
      (await life(p, t, { action: "progress", note: "  Evidence gathered.  " }))
        .status,
    ).toBe(200);
    const event = await db.adminActivity.findFirstOrThrow({
      where: { taskId: t, action: "task_progress" },
    });
    expect(event.actorId).toBe(a.id);
    expect(event.details).toMatchObject({ note: "Evidence gathered." });
    expect(event.createdAt).toBeInstanceOf(Date);
    expect((await life(p, t, { action: "progress", note: " " })).status).toBe(
      400,
    );
    expect(
      (await life(p, t, { action: "progress", note: "x".repeat(3001) })).status,
    ).toBe(400);
    expect(
      (
        await life(
          p,
          t,
          { action: "progress", note: "Someone else's update" },
          b,
        )
      ).status,
    ).toBe(403);
    expect((await view(p, t, head)).status).toBe(200);
    expect((await view(p, t, other)).status).toBe(404);
  });
  it("requires execution and a valid deliverable, then transfers action to reviewer without completing", async () => {
    const { p, t } = await fixture();
    expect(
      (await life(p, t, { action: "submit", note: "Skip start" })).status,
    ).toBe(409);
    await life(p, t, { action: "start" });
    expect((await life(p, t, { action: "submit", note: " " })).status).toBe(
      400,
    );
    expect(
      (
        await life(p, t, {
          action: "submit",
          note: "Bad link",
          deliverableUrl: "javascript:alert(1)",
        })
      ).status,
    ).toBe(400);
    const id = await submit(p, t);
    const data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "in_review",
      assigneeId: a.id,
      completedAt: null,
    });
    expect(data.task.actionOwner.id).toBe(manager.id);
    expect(data.submissions[0]).toMatchObject({
      id,
      authorId: a.id,
      reviewerId: manager.id,
      decision: null,
    });
    expect(
      (await life(p, t, { action: "progress", note: "Late note" })).status,
    ).toBe(409);
  });
  it("preserves the complete request-changes, resume, resubmission and approval cycle", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    const first = await submit(p, t);
    expect(
      (
        await life(
          p,
          t,
          { action: "changes", submissionId: first, note: " " },
          manager,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await life(
          p,
          t,
          {
            action: "changes",
            submissionId: first,
            note: "Include the acceptance evidence.",
          },
          manager,
        )
      ).status,
    ).toBe(200);
    let data = await (await view(p, t)).json();
    expect(data.task.status).toBe("changes_requested");
    expect(data.task.actionOwner.id).toBe(a.id);
    expect(
      (await life(p, t, { action: "submit", note: "Skipped resume" })).status,
    ).toBe(409);
    expect((await life(p, t, { action: "resume" })).status).toBe(200);
    await life(p, t, { action: "progress", note: "Evidence added." });
    const second = await submit(p, t, "Revised deliverable with evidence");
    expect(
      (await life(p, t, { action: "approve", submissionId: first }, manager))
        .status,
    ).toBe(409);
    expect(
      (
        await life(
          p,
          t,
          { action: "approve", submissionId: second, note: "Accepted" },
          manager,
        )
      ).status,
    ).toBe(200);
    data = await (await view(p, t)).json();
    expect(data.task.status).toBe("completed");
    expect(data.task.completedAt).toBeTruthy();
    expect(data.task.actionOwner).toBeNull();
    expect(data.task.assigneeId).toBe(a.id);
    expect(data.submissions).toHaveLength(2);
    expect(
      data.submissions.find((s: { id: string }) => s.id === first),
    ).toMatchObject({
      decision: "changes_requested",
      reviewNote: "Include the acceptance evidence.",
      reviewedById: manager.id,
    });
    expect(
      data.submissions.find((s: { id: string }) => s.id === second),
    ).toMatchObject({ decision: "approved", reviewNote: "Accepted" });
  });
  it("enforces named-reviewer authority, membership, origin and self-review prevention", async () => {
    const { p, t } = await fixture();
    for (const u of [head, admin])
      await project(p, { action: "add_member", userId: u.id });
    await life(p, t, { action: "start" });
    const submissionId = await submit(p, t);
    for (const who of [a, b, head, admin])
      expect(
        (await life(p, t, { action: "approve", submissionId }, who)).status,
      ).toBe(403);
    expect(
      (await life(p, t, { action: "approve", submissionId }, other)).status,
    ).toBe(404);
    expect(
      (
        await LIFE(
          request({
            action: "approve",
            version: await version(p),
            submissionId,
          }),
          ctx(p, t),
        )
      ).status,
    ).toBe(401);
    const bad = request(
      { action: "approve", version: await version(p), submissionId },
      manager,
    );
    bad.headers.set("origin", "https://untrusted.invalid");
    expect((await LIFE(bad, ctx(p, t))).status).toBe(403);
    const { p: p2, t: t2 } = await fixture(false);
    await assign(p2, t2, {
      action: "assign",
      assigneeId: manager.id,
      reviewerId: b.id,
    });
    await assign(p2, t2, { action: "accept" }, manager);
    await life(p2, t2, { action: "start" }, manager);
    const s2 = await submit(p2, t2, "Manager's work", manager);
    expect(
      (await life(p2, t2, { action: "approve", submissionId: s2 }, manager))
        .status,
    ).toBe(403);
    expect(
      (await life(p2, t2, { action: "approve", submissionId: s2 }, b)).status,
    ).toBe(200);
  });
  it("serializes duplicate review decisions and preserves exactly one decision/event", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    const submissionId = await submit(p, t),
      v = await version(p);
    const results = await Promise.all([
      life(p, t, { action: "approve", submissionId }, manager, v),
      life(p, t, { action: "changes", submissionId, note: "Race" }, manager, v),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.adminActivity.count({
        where: {
          taskId: t,
          action: { in: ["task_completed", "task_changes_requested"] },
        },
      }),
    ).toBe(1);
  });
  it("reassignment of active work requires a reason, preserves submissions and requires fresh acceptance", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    await life(p, t, { action: "progress", note: "Initial work" });
    const old = await submit(p, t);
    expect(
      (await assign(p, t, { action: "assign", assigneeId: b.id })).status,
    ).toBe(400);
    expect(
      (
        await assign(p, t, {
          action: "assign",
          assigneeId: b.id,
          reason: "Coverage change",
        })
      ).status,
    ).toBe(200);
    let data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "open",
      assignmentStatus: "pending_acceptance",
      assigneeId: b.id,
      acknowledgedAt: null,
    });
    expect(data.submissions[0]).toMatchObject({
      id: old,
      decision: null,
      invalidationReason: "Active work reassigned: Coverage change",
    });
    expect((await life(p, t, { action: "start" }, b)).status).toBe(409);
    expect((await assign(p, t, { action: "accept" }, a)).status).toBe(403);
    await assign(p, t, { action: "accept" }, b);
    await life(p, t, { action: "start" }, b);
    const next = await submit(p, t, "Replacement work", b);
    expect(
      (await life(p, t, { action: "approve", submissionId: old }, manager))
        .status,
    ).toBe(409);
    expect(
      (await life(p, t, { action: "approve", submissionId: next }, manager))
        .status,
    ).toBe(200);
    data = await (await view(p, t)).json();
    expect(data.submissions).toHaveLength(2);
    expect(
      data.history.some(
        (h: { action: string }) => h.action === "task_progress",
      ),
    ).toBe(true);
  });
  it("blocks removal, role loss and normal disabling for active assignees and reviewers", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    for (const u of [a, manager]) {
      expect(
        (await ACCOUNT(request({ action: "disable" }, admin), ctx(u.id)))
          .status,
      ).toBe(409);
      expect(
        (await ROLE(request({ role: "department_head" }, admin), ctx(u.id)))
          .status,
      ).toBe(409);
      expect(
        (await project(p, { action: "remove_member", userId: u.id })).status,
      ).toBe(409);
    }
  });
  it("emergency disabled reviewer retains employee accountability and routes review resolution to Manager", async () => {
    const reviewer = await identity("emergency-reviewer");
    const { p, t } = await fixture();
    await project(p, { action: "add_member", userId: reviewer.id });
    await assign(p, t, { action: "reviewer", reviewerId: reviewer.id });
    await life(p, t, { action: "start" });
    const submissionId = await submit(p, t);
    expect(
      (
        await ACCOUNT(
          request(
            { action: "emergency-disable", reason: "Security removal" },
            admin,
          ),
          ctx(reviewer.id),
        )
      ).status,
    ).toBe(200);
    let data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "in_review",
      assigneeId: a.id,
      assignmentStatus: "accepted",
      reviewerId: null,
    });
    expect(data.task.actionOwner.id).toBe(manager.id);
    expect(
      (await life(p, t, { action: "approve", submissionId }, reviewer)).status,
    ).toBe(401);
    expect(
      (await assign(p, t, { action: "reviewer", reviewerId: a.id })).status,
    ).toBe(409);
    expect(
      (await assign(p, t, { action: "reviewer", reviewerId: manager.id }))
        .status,
    ).toBe(200);
    expect(
      (await life(p, t, { action: "approve", submissionId }, manager)).status,
    ).toBe(200);
    data = await (await view(p, t)).json();
    expect(data.submissions[0]).toMatchObject({
      reviewerId: reviewer.id,
      reviewedById: manager.id,
      decision: "approved",
    });
    expect(
      data.history.some(
        (h: { action: string }) => h.action === "reviewer_unavailable",
      ),
    ).toBe(true);
  });
  it("emergency disabled assignee withdraws pending review, preserves work and denies old sessions", async () => {
    const employee = await identity("emergency-assignee");
    const { p, t } = await fixture(false);
    await project(p, { action: "add_member", userId: employee.id });
    await assign(p, t, { action: "assign", assigneeId: employee.id });
    await assign(p, t, { action: "accept" }, employee);
    await life(p, t, { action: "start" }, employee);
    await submit(p, t, "Work by disabled employee", employee);
    expect(
      (
        await ACCOUNT(
          request(
            { action: "emergency-disable", reason: "Urgent removal" },
            admin,
          ),
          ctx(employee.id),
        )
      ).status,
    ).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "open",
      assignmentStatus: "unassigned",
      assigneeId: null,
    });
    expect(data.task.actionOwner.id).toBe(manager.id);
    expect(data.submissions[0].invalidatedAt).toBeTruthy();
    expect(
      (await life(p, t, { action: "progress", note: "Denied" }, employee))
        .status,
    ).toBe(401);
  });
  it("reviewer replacement rechecks eligibility and revokes the previous reviewer's authority immediately", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    const submissionId = await submit(p, t);
    expect(
      (await assign(p, t, { action: "reviewer", reviewerId: other.id })).status,
    ).toBe(409);
    expect(
      (await assign(p, t, { action: "reviewer", reviewerId: b.id })).status,
    ).toBe(200);
    expect(
      (await life(p, t, { action: "approve", submissionId }, manager)).status,
    ).toBe(403);
    expect(
      (await life(p, t, { action: "approve", submissionId }, b)).status,
    ).toBe(200);
    expect((await (await view(p, t)).json()).submissions[0]).toMatchObject({
      reviewerId: manager.id,
      reviewedById: b.id,
    });
  });
  it("parent completion waits for independent unfinished subtasks, without auto-completing either", async () => {
    const { p, t } = await fixture();
    const child = await task(p, "Child", t);
    await life(p, t, { action: "start" });
    const submissionId = await submit(p, t);
    expect(
      (await life(p, t, { action: "approve", submissionId }, manager)).status,
    ).toBe(409);
    await assign(p, child, { action: "assign", assigneeId: b.id });
    await assign(p, child, { action: "accept" }, b);
    await life(p, child, { action: "start" }, b);
    const s = await submit(p, child, "Child work", b);
    await life(p, child, { action: "approve", submissionId: s }, manager);
    expect((await (await view(p, t)).json()).task.status).toBe("in_review");
    expect(
      (await life(p, t, { action: "approve", submissionId }, manager)).status,
    ).toBe(200);
    expect(
      (
        await life(
          p,
          child,
          { action: "reopen", reason: "More child work" },
          manager,
        )
      ).status,
    ).toBe(409);
  });
  it("all unfinished lifecycle states block milestone/project closure, successful work permits completion", async () => {
    const { p, t } = await fixture();
    await project(p, {
      action: "milestone",
      milestone: {
        name: "Required delivery",
        targetDate: "2026-12-01",
        required: true,
        status: "planned",
        acceptanceCriteria: "Reviewed",
        description: "",
      },
    });
    const m = await db.milestone.findFirstOrThrow({ where: { projectId: p } });
    expect(
      (
        await TASK_UPDATE(
          request(
            {
              action: "edit",
              version: await version(p),
              title: "Lifecycle task",
              milestoneId: m.id,
            },
            manager,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    for (const step of [
      "open",
      "in_progress",
      "in_review",
      "changes_requested",
    ]) {
      if (step === "in_progress") await life(p, t, { action: "start" });
      if (step === "in_review") await submit(p, t);
      if (step === "changes_requested")
        await life(
          p,
          t,
          {
            action: "changes",
            submissionId: (await (await view(p, t)).json()).currentSubmissionId,
            note: "Revise",
          },
          manager,
        );
      expect(
        (await project(p, { action: "status", status: "completed" })).status,
      ).toBe(409);
      expect(
        (
          await project(p, {
            action: "milestone",
            milestoneId: m.id,
            milestone: {
              name: m.name,
              targetDate: "2026-12-01",
              required: true,
              status: "completed",
              acceptanceCriteria: "Reviewed",
              description: "",
            },
          })
        ).status,
      ).toBe(409);
    }
    await life(p, t, { action: "resume" });
    const s = await submit(p, t);
    await life(p, t, { action: "approve", submissionId: s }, manager);
    expect(
      (await project(p, { action: "status", status: "completed" })).status,
    ).toBe(409);
    expect(
      (
        await project(p, {
          action: "milestone",
          milestoneId: m.id,
          milestone: {
            name: m.name,
            targetDate: "2026-12-01",
            required: true,
            status: "completed",
            acceptanceCriteria: "Reviewed",
            description: "",
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await life(
          p,
          t,
          { action: "reopen", reason: "Closed milestone" },
          manager,
        )
      ).status,
    ).toBe(409);
    expect(
      (await project(p, { action: "status", status: "completed" })).status,
    ).toBe(200);
    expect(
      (
        await life(
          p,
          t,
          { action: "reopen", reason: "Closed project" },
          manager,
        )
      ).status,
    ).toBe(409);
  });
  it("serializes parent approval against new subtasks and reopening against project closure", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    const submissionId = await submit(p, t),
      v = await version(p);
    const parentRace = await Promise.all([
      life(p, t, { action: "approve", submissionId }, manager, v),
      TASK(
        request(
          { version: v, title: "Concurrent child", parentTaskId: t },
          manager,
        ),
        ctx(p),
      ),
    ]);
    expect([
      [200, 409],
      [409, 201],
    ]).toContainEqual(parentRace.map((r) => r.status));
    const { p: p2, t: t2 } = await fixture();
    await finish(p2, t2);
    const v2 = await version(p2);
    const closureRace = await Promise.all([
      life(p2, t2, { action: "reopen", reason: "New evidence" }, manager, v2),
      PROJECT_UPDATE(
        request(
          { version: v2, action: "status", status: "completed" },
          manager,
        ),
        ctx(p2),
      ),
    ]);
    expect(closureRace.map((r) => r.status).sort()).toEqual([200, 409]);
    const pRecord = await db.project.findUniqueOrThrow({ where: { id: p2 } });
    const tRecord = await db.task.findUniqueOrThrow({ where: { id: t2 } });
    expect(
      pRecord.status === "completed" && tRecord.status !== "completed",
    ).toBe(false);
  });
  it("reopening clears only current completion and preserves approval/submission history", async () => {
    const { p, t } = await fixture();
    await finish(p, t);
    const before = await (await view(p, t)).json();
    expect(
      (
        await life(
          p,
          t,
          { action: "reopen", reason: "Additional acceptance evidence" },
          a,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await life(
          p,
          t,
          { action: "reopen", reason: "Additional acceptance evidence" },
          manager,
        )
      ).status,
    ).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task).toMatchObject({
      status: "open",
      completedAt: null,
      assignmentStatus: "accepted",
      assigneeId: a.id,
    });
    expect(data.task.actionOwner.id).toBe(a.id);
    expect(data.submissions).toEqual(before.submissions);
    expect(data.history[0]).toMatchObject({
      action: "task_reopened",
      actorId: manager.id,
      details: { reason: "Additional acceptance evidence" },
    });
    await life(p, t, { action: "start" });
    const s = await submit(p, t, "Reopened work");
    await life(p, t, { action: "approve", submissionId: s }, manager);
    expect(await db.taskSubmission.count({ where: { taskId: t } })).toBe(2);
  });
  it("reopening invalid historical assignments requires an explicit new assignment/acceptance", async () => {
    const employee = await identity("completed-assignee");
    const { p, t } = await fixture(false);
    await project(p, { action: "add_member", userId: employee.id });
    await assign(p, t, { action: "assign", assigneeId: employee.id });
    await assign(p, t, { action: "accept" }, employee);
    await life(p, t, { action: "start" }, employee);
    const s = await submit(p, t, "Completed before disable", employee);
    await life(p, t, { action: "approve", submissionId: s }, manager);
    expect(
      (await ACCOUNT(request({ action: "disable" }, admin), ctx(employee.id)))
        .status,
    ).toBe(200);
    expect(
      (
        await life(
          p,
          t,
          { action: "reopen", reason: "Fresh responsibility required" },
          manager,
        )
      ).status,
    ).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task.assignmentStatus).toBe("unassigned");
    expect(data.task.actionOwner.id).toBe(manager.id);
    expect(data.submissions[0].authorId).toBe(employee.id);
  });
  it("cancellation retains progress/submissions and prevents every further execution/review action", async () => {
    const { p, t } = await fixture();
    await life(p, t, { action: "start" });
    await life(p, t, { action: "progress", note: "Retained work" });
    const s = await submit(p, t);
    expect(
      (
        await TASK_UPDATE(
          request(
            {
              action: "cancel",
              version: await version(p),
              reason: "Withdrawn scope",
            },
            manager,
          ),
          ctx(p, t),
        )
      ).status,
    ).toBe(200);
    const data = await (await view(p, t)).json();
    expect(data.task.actionOwner).toBeNull();
    expect(data.submissions[0].invalidatedAt).toBeTruthy();
    expect(
      data.history.some(
        (h: { action: string }) => h.action === "task_progress",
      ),
    ).toBe(true);
    for (const input of [
      { action: "start" },
      { action: "resume" },
      { action: "progress", note: "No more work" },
      { action: "submit", note: "No more work" },
      { action: "approve", submissionId: s },
      { action: "changes", submissionId: s, note: "No more work" },
    ])
      expect(
        (
          await life(
            p,
            t,
            input,
            input.action === "approve" || input.action === "changes"
              ? manager
              : a,
          )
        ).status,
      ).toBe(409);
    expect(
      (await life(p, t, { action: "reopen", reason: "Cancelled" }, manager))
        .status,
    ).toBe(409);
  });
  it("My Work groups only current user's accepted work and named reviews", async () => {
    const { p, t } = await fixture();
    let data = await (await MY_WORK(request(undefined, a))).json();
    expect(
      data.groups
        .find((g: { key: string }) => g.key === "ready")
        .tasks.some((row: { id: string }) => row.id === t),
    ).toBe(true);
    await life(p, t, { action: "start" });
    data = await (await MY_WORK(request(undefined, a))).json();
    expect(
      data.groups
        .find((g: { key: string }) => g.key === "progress")
        .tasks.some((row: { id: string }) => row.id === t),
    ).toBe(true);
    const s = await submit(p, t);
    data = await (await MY_WORK(request(undefined, manager))).json();
    expect(
      data.groups
        .find((g: { key: string }) => g.key === "review")
        .tasks.some((row: { id: string }) => row.id === t),
    ).toBe(true);
    const bWork = await (await MY_WORK(request(undefined, b))).json();
    expect(
      bWork.groups.every((g: { tasks: { id: string }[] }) =>
        g.tasks.every((row) => row.id !== t),
      ),
    ).toBe(true);
    await life(
      p,
      t,
      { action: "changes", submissionId: s, note: "Revise" },
      manager,
    );
    data = await (await MY_WORK(request(undefined, a))).json();
    expect(
      data.groups
        .find((g: { key: string }) => g.key === "changes")
        .tasks.some((row: { id: string }) => row.id === t),
    ).toBe(true);
  });
});

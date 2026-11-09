import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { authorizeRequest } from "./authorization";
import { AccountError } from "./access-error";
import { primaryRole } from "./roles";
import { assignmentPeople } from "./assignment-data";
import { eligibleOperationalUser, taskActionOwner } from "./assignment-rules";
import { openBlockers, withBlocker } from "./blocker-data";
import { isTaskTerminal, unfinishedTaskStatuses } from "./task-rules";
import { projectStatuses, isClosed } from "./project-rules";
import {
  attentionReason,
  compareAttention,
  dueWindow,
} from "./workspace-rules";
import { activeMilliseconds } from "./work-session-data";
import { overlappingWork } from "./work-time-rules";
import { workClock } from "./work-clock";
import {
  canViewReports,
  reportingWeek,
  reportTaskFilters,
  taskCompletion,
  type ReportTaskFilter,
} from "./report-rules";
import { serialize } from "./projects";

const person = { id: true, name: true } as const;
const projectSelect = {
  id: true,
  name: true,
  status: true,
  targetDate: true,
  managerId: true,
  manager: { select: person },
  members: {
    where: { removedAt: null },
    select: {
      user: {
        select: { ...person, role: true, operationalRole: true, banned: true },
      },
    },
  },
} satisfies Prisma.ProjectSelect;
const taskSelect = {
  id: true,
  title: true,
  projectId: true,
  status: true,
  priority: true,
  dueDate: true,
  assigneeId: true,
  reviewerId: true,
  assignmentStatus: true,
  estimatedHours: true,
  ...assignmentPeople,
  ...openBlockers,
  submissions: {
    where: { decision: null, invalidatedAt: null },
    take: 1,
    select: { id: true, authorId: true, reviewerId: true },
  },
} satisfies Prisma.TaskSelect;
const sessionSelect = {
  id: true,
  state: true,
  recordedMilliseconds: true,
  employee: { select: person },
  intervals: { orderBy: [{ startedAt: "asc" }, { id: "asc" }] },
  corrections: {
    orderBy: { revision: "desc" },
    take: 1,
    select: { correctedMilliseconds: true },
  },
} satisfies Prisma.WorkSessionSelect;
type Project = Prisma.ProjectGetPayload<{ select: typeof projectSelect }>;
type Row = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;
function taskView(
  row: Row,
  project: Project,
  today: string,
  eligible: ReadonlySet<string>,
) {
  const t = withBlocker(row),
    owner = taskActionOwner(t, project.manager);
  const pendingReview =
    t.status === "in_review" &&
    t.assignmentStatus === "accepted" &&
    !isClosed(project.status) &&
    !t.blocker &&
    !!t.assigneeId &&
    !!t.reviewerId &&
    t.reviewerId !== t.assigneeId &&
    eligible.has(t.assigneeId) &&
    eligible.has(t.reviewerId) &&
    t.submissions.some(
      (s) => s.authorId === t.assigneeId && s.reviewerId === t.reviewerId,
    );
  const reason = attentionReason(t, owner?.id ?? project.managerId);
  return {
    id: t.id,
    title: t.title,
    projectId: t.projectId,
    projectName: project.name,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate,
    assignmentStatus: t.assignmentStatus,
    assignee: t.assignee,
    reviewer: t.reviewer,
    actionOwner: owner,
    reason,
    overdue:
      !isTaskTerminal(t.status) && dueWindow(t.dueDate, today) === "overdue",
    blocked: !!t.blocker,
    pendingReview,
    managerAction: !isTaskTerminal(t.status) && owner?.id === project.managerId,
    managementResolution:
      !isTaskTerminal(t.status) &&
      owner?.id === project.managerId &&
      (reason === "Manager resolution required" ||
        !!(t.blocker && !t.blocker.resolverEligible)),
    currentAssigned:
      !isTaskTerminal(t.status) &&
      !!t.assigneeId &&
      ["pending_acceptance", "accepted"].includes(t.assignmentStatus),
  };
}
type TaskView = ReturnType<typeof taskView>;
const pageNumber = (raw: string | undefined) =>
  Math.max(1, Math.min(100000, Math.floor(Number(raw)) || 1));
function page<T>(rows: T[], raw: string | undefined) {
  const pages = Math.max(1, Math.ceil(rows.length / 25)),
    number = Math.min(pages, pageNumber(raw));
  return {
    rows: rows.slice((number - 1) * 25, number * 25),
    page: number,
    pages,
    total: rows.length,
  };
}
export async function reports(
  db: PrismaClient,
  headers: Headers,
  raw: Record<string, string | undefined> = {},
) {
  return db.$transaction(
    async (tx) => {
      const actor = await authorizeRequest(tx, headers);
      if (!canViewReports(actor))
        throw new AccountError(
          403,
          "Management reports require a Manager or Department Head role.",
        );
      const role = primaryRole(actor),
        now = await workClock(tx),
        week = reportingWeek(now),
        today = new Date(week.today + "T00:00:00Z"),
        soon = new Date(today);
      soon.setUTCDate(soon.getUTCDate() + 7);
      const scope: Prisma.ProjectWhereInput =
        role === "department_head"
          ? {}
          : {
              managerId: actor.id,
              members: { some: { userId: actor.id, removedAt: null } },
            };
      if (
        raw.projectId &&
        !(await tx.project.count({
          where: { AND: [scope, { id: raw.projectId.slice(0, 128) }] },
        }))
      )
        throw new AccountError(404, "Project not found.");
      const filters = {
        q: (raw.q ?? "").trim().slice(0, 160),
        status: projectStatuses.includes(raw.status as never)
          ? raw.status!
          : "",
        managerId: (raw.managerId ?? "").slice(0, 128),
        overdue: raw.overdue === "yes",
        blocked: raw.blocked === "yes",
        target: raw.target === "watch" ? "watch" : "",
        projectId: (raw.projectId ?? "").slice(0, 128),
      };
      const where: Prisma.ProjectWhereInput = {
        AND: [
          scope,
          ...(filters.projectId ? [{ id: filters.projectId }] : []),
          ...(filters.q
            ? [{ name: { contains: filters.q, mode: "insensitive" as const } }]
            : []),
          ...(filters.status
            ? [{ status: filters.status as (typeof projectStatuses)[number] }]
            : []),
          ...(filters.managerId ? [{ managerId: filters.managerId }] : []),
          ...(filters.overdue
            ? [
                {
                  tasks: {
                    some: {
                      status: { in: [...unfinishedTaskStatuses] },
                      dueDate: { lt: today },
                    },
                  },
                },
              ]
            : []),
          ...(filters.blocked
            ? [
                {
                  tasks: {
                    some: { blockers: { some: { status: "open" as const } } },
                  },
                },
              ]
            : []),
          ...(filters.target
            ? [
                {
                  status: {
                    notIn: ["completed" as const, "cancelled" as const],
                  },
                  targetDate: { lte: soon },
                },
              ]
            : []),
        ],
      };
      const projects = await tx.project.findMany({
        where,
        select: projectSelect,
        orderBy: [{ targetDate: "asc" }, { id: "asc" }],
      });
      const managers = await tx.project.findMany({
        where: scope,
        distinct: ["managerId"],
        select: { manager: { select: person } },
        orderBy: { managerId: "asc" },
      });
      const ids = projects.map((p) => p.id),
        byId = new Map(projects.map((p) => [p.id, p]));
      const eligibleByProject = new Map(
        projects.map((p) => [
          p.id,
          new Set(
            p.members
              .filter((m) => !m.user.banned && eligibleOperationalUser(m.user))
              .map((m) => m.user.id),
          ),
        ]),
      );
      const statusCounts = await tx.task.groupBy({
        by: ["projectId", "status"],
        where: { projectId: { in: ids } },
        _count: { _all: true },
      });
      const leaves = await tx.task.groupBy({
        by: ["projectId", "status"],
        where: {
          projectId: { in: ids },
          status: { not: "cancelled" },
          subtasks: { none: {} },
        },
        _count: { _all: true },
      });
      const summaries = new Map(
        projects.map((p) => [
          p.id,
          {
            id: p.id,
            name: p.name,
            status: p.status,
            manager: p.manager,
            targetDate: p.targetDate,
            open: 0,
            completed: 0,
            overdue: 0,
            blockers: 0,
            reviews: 0,
            leafTotal: 0,
            leafCompleted: 0,
            completion: null as number | null,
          },
        ]),
      );
      for (const c of statusCounts) {
        const s = summaries.get(c.projectId)!;
        if (!isTaskTerminal(c.status)) s.open += c._count._all;
        if (c.status === "completed") s.completed += c._count._all;
      }
      for (const c of leaves) {
        const s = summaries.get(c.projectId)!;
        s.leafTotal += c._count._all;
        if (c.status === "completed") s.leafCompleted += c._count._all;
      }
      for (const s of summaries.values())
        s.completion = taskCompletion(s.leafCompleted, s.leafTotal);
      const people = new Map<
        string,
        {
          id: string;
          name: string;
          currentMember: boolean;
          open: number;
          overdue: number;
          inProgress: number;
          estimatedCents: number;
          recordedMilliseconds: number;
        }
      >();
      const member = (id: string, name: string, currentMember = false) => {
        let row = people.get(id);
        if (!row) {
          row = {
            id,
            name,
            currentMember,
            open: 0,
            overdue: 0,
            inProgress: 0,
            estimatedCents: 0,
            recordedMilliseconds: 0,
          };
          people.set(id, row);
        } else if (currentMember) row.currentMember = true;
        return row;
      };
      for (const p of projects)
        for (const m of p.members) member(m.user.id, m.user.name, true);
      const tasks: TaskView[] = [];
      let cursor: string | undefined;
      for (;;) {
        const rows = await tx.task.findMany({
          where: {
            projectId: { in: ids },
            OR: [
              { status: { in: [...unfinishedTaskStatuses] } },
              { blockers: { some: { status: "open" } } },
            ],
            ...(cursor ? { id: { gt: cursor } } : {}),
          },
          select: taskSelect,
          orderBy: { id: "asc" },
          take: 200,
        });
        for (const t of rows) {
          const view = taskView(
            t,
            byId.get(t.projectId)!,
            week.today,
            eligibleByProject.get(t.projectId)!,
          );
          tasks.push(view);
          const s = summaries.get(t.projectId)!;
          if (view.overdue) s.overdue++;
          if (view.blocked) s.blockers++;
          if (view.pendingReview) s.reviews++;
          if (view.currentAssigned && t.assignee) {
            const person = member(t.assignee.id, t.assignee.name);
            person.open++;
            if (view.overdue) person.overdue++;
            if (t.status === "in_progress") person.inProgress++;
            person.estimatedCents += Math.round(
              Number(t.estimatedHours ?? 0) * 100,
            );
          }
        }
        if (rows.length < 200) break;
        cursor = rows[rows.length - 1].id;
      }
      cursor = undefined;
      // Include all intervals of a boundary-overlapping session so correction
      // budgets consume earlier active time exactly as in M08, never paused time.
      for (;;) {
        const sessions: Prisma.WorkSessionGetPayload<{
          select: typeof sessionSelect;
        }>[] = await tx.workSession.findMany({
          where: {
            task: { projectId: { in: ids } },
            intervals: {
              some: {
                startedAt: { lt: week.end },
                OR: [{ endedAt: null }, { endedAt: { gt: week.start } }],
              },
            },
            ...(cursor ? { id: { gt: cursor } } : {}),
          },
          select: sessionSelect,
          orderBy: { id: "asc" },
          take: 200,
        });
        for (const s of sessions)
          member(s.employee.id, s.employee.name).recordedMilliseconds += Number(
            overlappingWork(
              s.intervals,
              s.corrections[0]?.correctedMilliseconds ??
                activeMilliseconds(s, now),
              week.start,
              week.end,
              now,
            ),
          );
        if (sessions.length < 200) break;
        cursor = sessions[sessions.length - 1].id;
      }
      tasks.sort((a, b) => compareAttention(a, b, week.today));
      const selectedFilter: ReportTaskFilter = reportTaskFilters.includes(
        raw.taskFilter as ReportTaskFilter,
      )
        ? (raw.taskFilter as ReportTaskFilter)
        : "open";
      const employeeId = (raw.employeeId ?? "").slice(0, 128);
      const matches = (t: TaskView, filter: ReportTaskFilter) => {
        if (employeeId && t.assignee?.id !== employeeId) return false;
        if (filter === "overdue") return t.overdue;
        if (filter === "reviews") return t.pendingReview;
        if (filter === "blockers") return t.blocked;
        if (filter === "management") return t.managementResolution;
        if (filter === "manager_action") return t.managerAction;
        if (filter === "assigned") return t.currentAssigned;
        if (filter === "assigned_overdue")
          return t.currentAssigned && t.overdue;
        if (filter === "in_progress")
          return t.currentAssigned && t.status === "in_progress";
        return !isTaskTerminal(t.status);
      };
      let taskPage;
      if (selectedFilter === "all" || selectedFilter === "completed") {
        const taskWhere: Prisma.TaskWhereInput = {
          projectId: { in: ids },
          ...(selectedFilter === "completed" ? { status: "completed" } : {}),
          ...(employeeId ? { assigneeId: employeeId } : {}),
        };
        const total = await tx.task.count({ where: taskWhere }),
          pages = Math.max(1, Math.ceil(total / 25)),
          number = Math.min(pages, pageNumber(raw.taskPage));
        const rows = await tx.task.findMany({
          where: taskWhere,
          select: taskSelect,
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }],
          skip: (number - 1) * 25,
          take: 25,
        });
        taskPage = {
          rows: rows.map((t) =>
            taskView(
              t,
              byId.get(t.projectId)!,
              week.today,
              eligibleByProject.get(t.projectId)!,
            ),
          ),
          page: number,
          pages,
          total,
        };
      } else
        taskPage = page(
          tasks.filter((t) => matches(t, selectedFilter)),
          raw.taskPage,
        );
      const milestonesWhere: Prisma.MilestoneWhereInput = {
        projectId: { in: ids },
        project: { status: { notIn: ["completed", "cancelled"] } },
        status: { notIn: ["completed", "cancelled"] },
        targetDate: { lte: soon },
      };
      const milestoneTotal = await tx.milestone.count({
          where: milestonesWhere,
        }),
        milestonePages = Math.max(1, Math.ceil(milestoneTotal / 25)),
        milestonePage = Math.min(milestonePages, pageNumber(raw.milestonePage));
      const milestones = await tx.milestone.findMany({
        where: milestonesWhere,
        select: {
          id: true,
          name: true,
          projectId: true,
          targetDate: true,
          status: true,
        },
        orderBy: [{ targetDate: "asc" }, { id: "asc" }],
        skip: (milestonePage - 1) * 25,
        take: 25,
      });
      const projectRows = [...summaries.values()];
      const totals = projectRows.reduce(
        (n, p) => ({
          projects: n.projects + 1,
          active: n.active + (p.status === "active" ? 1 : 0),
          open: n.open + p.open,
          completed: n.completed + p.completed,
          overdue: n.overdue + p.overdue,
          reviews: n.reviews + p.reviews,
          blockers: n.blockers + p.blockers,
        }),
        {
          projects: 0,
          active: 0,
          open: 0,
          completed: 0,
          overdue: 0,
          reviews: 0,
          blockers: 0,
        },
      );
      const targets = projectRows.filter(
        (p) => !isClosed(p.status) && p.targetDate <= soon,
      );
      return serialize({
        role,
        userId: actor.id,
        serverNow: now,
        week: { startDate: week.startDate, endDate: week.endDate },
        today: week.today,
        filters,
        view: ["tasks", "workload"].includes(raw.view ?? "")
          ? raw.view!
          : "projects",
        taskFilter: selectedFilter,
        employeeId,
        totals,
        managers: managers
          .map((m) => m.manager)
          .sort((a, b) => a.name.localeCompare(b.name)),
        projects: page(projectRows, raw.projectPage),
        attention: page(
          tasks.filter((t) => t.managerAction),
          raw.attentionPage,
        ),
        tasks: taskPage,
        targets: {
          projects: targets.slice(0, 5),
          projectTotal: targets.length,
          milestones: {
            rows: milestones.map((m) => ({
              ...m,
              projectName: byId.get(m.projectId)!.name,
            })),
            page: milestonePage,
            pages: milestonePages,
            total: milestoneTotal,
          },
        },
        workload: page(
          [...people.values()]
            .sort(
              (a, b) =>
                a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
            )
            .map(({ estimatedCents, ...p }) => ({
              ...p,
              estimatedHours: estimatedCents / 100,
            })),
          raw.workloadPage,
        ),
      });
    },
    { isolationLevel: "RepeatableRead", timeout: 30000 },
  );
}
export type ReportData = Awaited<ReturnType<typeof reports>>;

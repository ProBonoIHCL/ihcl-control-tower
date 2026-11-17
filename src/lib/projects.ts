import type { PrismaClient, Prisma, User } from "../generated/prisma/client";
import { authorizeRequest, type Database } from "./authorization";
import { AccountError } from "./access-error";
import { requireResponsibilitiesResolved } from "./task-responsibilities";
import { unfinishedTaskStatuses } from "./task-rules";
import { stopWorkSessions } from "./work-session-control";
import { timeHistoryScope } from "./work-time-rules";
import { managerTransferDraft, notifyEvent } from "./notifications";
import { primaryRole } from "./roles";
import { canCreateProject, isClosed, isProjectManager } from "./project-rules";
import {
  createProjectSchema,
  projectMutationSchema,
} from "./project-validation";

const person = { id: true, name: true } as const;
const projectInclude = {
  manager: { select: person },
  creator: { select: person },
} as const;
type Actor = Pick<User, "id" | "role" | "operationalRole">;
export function scope(user: Actor): Prisma.ProjectWhereInput {
  return primaryRole(user) === "department_head"
    ? {}
    : {
        members: { some: { userId: user.id, removedAt: null } },
      };
}
const dates = (input: { startDate: string | null; targetDate: string }) => ({
  startDate: input.startDate ? new Date(`${input.startDate}T00:00:00Z`) : null,
  targetDate: new Date(`${input.targetDate}T00:00:00Z`),
});
type JsonDates<T> = T extends Date
  ? string
  : T extends Array<infer U>
    ? JsonDates<U>[]
    : T extends object
      ? { [K in keyof T]: JsonDates<T[K]> }
      : T;
export function serialize<T>(value: T): JsonDates<T> {
  // DTOs contain only explicitly selected public fields; JSON normalizes dates.
  return JSON.parse(JSON.stringify(value));
}
export async function projectPeople(db: Database, managersOnly = false) {
  return db.user.findMany({
    where: {
      banned: false,
      ...(managersOnly ? { role: "user", operationalRole: "manager" } : {}),
    },
    select: person,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}
export async function listProjects(
  db: PrismaClient,
  headers: Headers,
  query: { q?: string; status?: string; page?: string } = {},
) {
  const user = await authorizeRequest(db, headers);
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(query.page) || 1)),
  );
  const status = [
    "planned",
    "active",
    "on_hold",
    "completed",
    "cancelled",
  ].includes(query.status ?? "")
    ? (query.status as Prisma.EnumProjectStatusFilter["equals"])
    : undefined;
  const rows = await db.project.findMany({
    where: {
      AND: [
        scope(user),
        {
          name: {
            contains: (query.q ?? "").slice(0, 120),
            mode: "insensitive",
          },
          status,
        },
      ],
    },
    include: projectInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 26,
    skip: (page - 1) * 25,
  });
  return {
    projects: serialize(rows.slice(0, 25)),
    page,
    hasNext: rows.length > 25,
    canCreate: canCreateProject(user),
    canChooseManager: primaryRole(user) === "department_head",
    managers:
      primaryRole(user) === "department_head"
        ? await projectPeople(db, true)
        : [],
  };
}
export async function getProject(
  db: PrismaClient,
  headers: Headers,
  id: string,
  historyPage = 1,
) {
  const user = await authorizeRequest(db, headers);
  const project = await db.project.findFirst({
    where: { id, ...scope(user) },
    include: {
      ...projectInclude,
      members: {
        where: { removedAt: null },
        include: { user: { select: { ...person, banned: true } } },
        orderBy: { createdAt: "asc" },
      },
      milestones: { orderBy: [{ position: "asc" }, { id: "asc" }] },
    },
  });
  if (!project) throw new AccountError(404, "Project not found.");
  const canManage =
    isProjectManager(user, project) && !isClosed(project.status);
  const canTransfer =
    !isClosed(project.status) &&
    (canManage || primaryRole(user) === "department_head");
  const page = Math.max(1, Math.min(100000, Math.floor(historyPage) || 1));
  const history = await db.adminActivity.findMany({
    where: { projectId: id, ...timeHistoryScope(user, project) },
    include: { actor: { select: person } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 26,
    skip: (page - 1) * 25,
  });
  return {
    project: serialize(project),
    canManage,
    canTransfer,
    people: canManage ? await projectPeople(db) : [],
    managers: canTransfer ? await projectPeople(db, true) : [],
    history: serialize(history.slice(0, 25)),
    historyPage: page,
    hasMoreHistory: history.length > 25,
  };
}
export type ProjectView = Awaited<ReturnType<typeof getProject>>;
export type ProjectList = Awaited<ReturnType<typeof listProjects>>;

// Shared by task reads and writes; project membership remains the access boundary.
export async function authorizeProject(
  db: Database,
  headers: Headers,
  id: string,
) {
  const actor = await authorizeRequest(db, headers);
  const project = await db.project.findFirst({
    where: { id, ...scope(actor) },
  });
  if (!project) throw new AccountError(404, "Project not found.");
  return { actor, project };
}

async function eligibleManager(db: Database, id: string) {
  const manager = await db.user.findUnique({ where: { id } });
  if (!manager || manager.banned || primaryRole(manager) !== "manager")
    throw new AccountError(409, "Choose an active user with the Manager role.");
  return manager;
}

export async function createProject(
  db: PrismaClient,
  headers: Headers,
  input: unknown,
) {
  return db.$transaction(
    async (tx) => {
      // Share the M02/M03 lock so role/disable changes and operational changes cannot race.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const actor = await authorizeRequest(tx, headers);
      if (!canCreateProject(actor))
        throw new AccountError(
          403,
          "Project creation requires a Manager or Department Head.",
        );
      const parsed = createProjectSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the project details.",
        );
      const data = parsed.data;
      const managerId =
        primaryRole(actor) === "manager" ? actor.id : data.managerId;
      if (
        !managerId ||
        (primaryRole(actor) === "manager" &&
          data.managerId &&
          data.managerId !== actor.id)
      )
        throw new AccountError(
          403,
          "Managers must create projects under their own management.",
        );
      await eligibleManager(tx, managerId);
      const project = await tx.project.create({
        data: {
          name: data.name,
          description: data.description,
          ...dates(data),
          managerId,
          creatorId: actor.id,
          members: { create: { userId: managerId } },
        },
      });
      await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          projectId: project.id,
          action: "project_created",
          details: {
            name: project.name,
            managerId,
            targetDate: data.targetDate,
          },
        },
      });
      return { id: project.id };
    },
    { timeout: 15000 },
  );
}

export async function mutateProject(
  db: PrismaClient,
  headers: Headers,
  id: string,
  input: unknown,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const actor = await authorizeRequest(tx, headers);
      const project = await tx.project.findFirst({
        where: { id, ...scope(actor) },
      });
      if (!project) throw new AccountError(404, "Project not found.");
      const parsed = projectMutationSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          parsed.error.issues[0]?.message ?? "Check the project details.",
        );
      const data = parsed.data;
      if (!(
        isProjectManager(actor, project) ||
        (data.action === "transfer" && primaryRole(actor) === "department_head")
      ))
        throw new AccountError(
          403,
          "Only the designated project manager may make this change.",
        );
      if (isClosed(project.status))
        throw new AccountError(
          409,
          "Completed and cancelled projects are read-only. Reopening is not supported.",
        );
      if (project.version !== data.version)
        throw new AccountError(
          409,
          "This project changed. Refresh and try again.",
        );
      let action: Prisma.AdminActivityCreateInput["action"] = "project_updated";
      let details: Prisma.InputJsonObject = {};
      let milestoneId: string | undefined;
      let subjectUserId: string | undefined;
      if (data.action === "edit") {
        details = {
          previous: {
            name: project.name,
            description: project.description,
            startDate: project.startDate?.toISOString().slice(0, 10) ?? null,
            targetDate: project.targetDate.toISOString().slice(0, 10),
          },
          next: {
            name: data.name,
            description: data.description,
            startDate: data.startDate,
            targetDate: data.targetDate,
          },
        };
        await tx.project.update({
          where: { id },
          data: {
            name: data.name,
            description: data.description,
            ...dates(data),
          },
        });
      } else if (data.action === "status") {
        if (data.status === project.status)
          throw new AccountError(409, "The project already has that status.");
        await eligibleManager(tx, project.managerId);
        if (
          (data.status === "completed" || data.status === "cancelled") &&
          (await tx.task.count({
            where: {
              projectId: id,
              status: { in: [...unfinishedTaskStatuses] },
            },
          }))
        )
          throw new AccountError(
            409,
            "Open tasks or other unfinished work prevent project closure. Complete or explicitly cancel them first.",
          );
        if (
          data.status === "completed" &&
          (await tx.milestone.count({
            where: {
              projectId: id,
              required: true,
              status: { not: "completed" },
            },
          }))
        )
          throw new AccountError(
            409,
            "Complete all required milestones before completing the project. Cancelled required milestones are not delivered.",
          );
        if (
          data.status === "cancelled" &&
          (await tx.milestone.count({
            where: {
              projectId: id,
              status: { in: ["planned", "in_progress"] },
            },
          }))
        )
          throw new AccountError(
            409,
            "Complete or explicitly cancel open milestones before cancelling the project.",
          );
        action = "project_status_changed";
        details = { previousStatus: project.status, status: data.status };
        await tx.project.update({
          where: { id },
          data: { status: data.status },
        });
        if (data.status === "on_hold" || isClosed(data.status))
          await stopWorkSessions(
            tx,
            actor.id,
            { task: { projectId: id } },
            `Project changed to ${data.status.replaceAll("_", " ")}.`,
          );
      } else if (data.action === "transfer") {
        const incoming = await eligibleManager(tx, data.managerId);
        if (incoming.id === project.managerId)
          throw new AccountError(409, "Choose a different project manager.");
        await tx.projectMembership.upsert({
          where: { projectId_userId: { projectId: id, userId: incoming.id } },
          create: { projectId: id, userId: incoming.id },
          update: { removedAt: null },
        });
        await tx.project.update({
          where: { id },
          data: { managerId: incoming.id },
        });
        action = "project_manager_transferred";
        details = {
          previousManagerId: project.managerId,
          previousManagerName: (
            await tx.user.findUniqueOrThrow({
              where: { id: project.managerId },
              select: person,
            })
          ).name,
          managerId: incoming.id,
          managerName: incoming.name,
        };
        subjectUserId = incoming.id;
      } else if (
        data.action === "add_member" ||
        data.action === "remove_member"
      ) {
        const target = await tx.user.findUnique({ where: { id: data.userId } });
        if (!target) throw new AccountError(404, "Account not found.");
        if (data.action === "remove_member") {
          if (data.userId === project.managerId)
            throw new AccountError(
              409,
              "Transfer management before removing the project manager.",
            );
          await requireResponsibilitiesResolved(tx, data.userId, id);
          await stopWorkSessions(
            tx,
            actor.id,
            { employeeId: data.userId, task: { projectId: id } },
            "Project membership removed.",
          );
          const result = await tx.projectMembership.updateMany({
            where: { projectId: id, userId: data.userId, removedAt: null },
            data: { removedAt: new Date() },
          });
          if (!result.count)
            throw new AccountError(404, "Membership not found.");
        } else {
          if (target.banned)
            throw new AccountError(
              409,
              "Only active accounts may join projects.",
            );
          if (
            await tx.projectMembership.findFirst({
              where: { projectId: id, userId: data.userId, removedAt: null },
            })
          )
            throw new AccountError(
              409,
              "That project membership already exists.",
            );
          await tx.projectMembership.upsert({
            where: { projectId_userId: { projectId: id, userId: data.userId } },
            create: { projectId: id, userId: data.userId },
            update: { removedAt: null },
          });
        }
        action =
          data.action === "add_member"
            ? "project_member_added"
            : "project_member_removed";
        details = { userId: target.id, name: target.name };
        subjectUserId = target.id;
      } else if (data.action === "milestone") {
        const previous = data.milestoneId
          ? await tx.milestone.findFirst({
              where: { id: data.milestoneId, projectId: id },
            })
          : null;
        if (data.milestoneId && !previous)
          throw new AccountError(404, "Milestone not found.");
        if (
          previous &&
          (data.milestone.status === "completed" ||
            data.milestone.status === "cancelled") &&
          (await tx.task.count({
            where: {
              projectId: id,
              milestoneId: previous.id,
              status: { in: [...unfinishedTaskStatuses] },
            },
          }))
        )
          throw new AccountError(
            409,
            "Open tasks or other unfinished work prevent milestone closure. Complete or explicitly cancel them first.",
          );
        const fields = {
          ...data.milestone,
          cancellationReason:
            data.milestone.status === "cancelled"
              ? data.milestone.cancellationReason
              : null,
          targetDate: new Date(`${data.milestone.targetDate}T00:00:00Z`),
        };
        const last = await tx.milestone.aggregate({
          where: { projectId: id },
          _max: { position: true },
        });
        const milestone = previous
          ? await tx.milestone.update({
              where: { id: previous.id },
              data: fields,
            })
          : await tx.milestone.create({
              data: {
                ...fields,
                projectId: id,
                position: (last._max.position ?? -1) + 1,
              },
            });
        milestoneId = milestone.id;
        if (isClosed(milestone.status))
          await stopWorkSessions(
            tx,
            actor.id,
            { task: { milestoneId: milestone.id } },
            `Milestone changed to ${milestone.status}.`,
          );
        action = !previous
          ? "milestone_created"
          : milestone.status === "completed" && previous.status !== "completed"
            ? "milestone_completed"
            : milestone.status === "cancelled" &&
                previous.status !== "cancelled"
              ? "milestone_cancelled"
              : "milestone_updated";
        details = {
          previous: previous
            ? {
                name: previous.name,
                description: previous.description,
                status: previous.status,
                targetDate: previous.targetDate.toISOString().slice(0, 10),
                required: previous.required,
                acceptanceCriteria: previous.acceptanceCriteria,
                cancellationReason: previous.cancellationReason,
              }
            : null,
          next: {
            ...data.milestone,
            cancellationReason: fields.cancellationReason,
          },
          name: milestone.name,
        };
      } else if (data.action === "reorder") {
        const milestones = await tx.milestone.findMany({
          where: { projectId: id },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        if (
          new Set(data.milestoneIds).size !== milestones.length ||
          data.milestoneIds.length !== milestones.length ||
          milestones.some((m) => !data.milestoneIds.includes(m.id))
        )
          throw new AccountError(
            400,
            "Supply every project milestone exactly once.",
          );
        for (const [position, milestoneId] of data.milestoneIds.entries())
          await tx.milestone.update({
            where: { id: milestoneId },
            data: { position },
          });
        action = "milestones_reordered";
        details = {
          previous: milestones.map((m) => m.id),
          next: data.milestoneIds,
        };
      }
      await tx.project.update({
        where: { id, version: data.version },
        data: { version: { increment: 1 } },
      });
      const activity = await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          projectId: id,
          milestoneId,
          subjectUserId,
          action,
          details,
        },
      });
      if (action === "project_manager_transferred" && subjectUserId)
        await notifyEvent(tx, { activityId: activity.id, actorId: actor.id }, [
          managerTransferDraft(actor.name, project, subjectUserId),
        ]);
      return { id };
    },
    { timeout: 15000 },
  );
}

export async function requireManagerTransfer(db: Database, userId: string) {
  if (
    await db.project.count({
      where: {
        managerId: userId,
        status: { in: ["planned", "active", "on_hold"] },
      },
    })
  )
    throw new AccountError(
      409,
      "Transfer this user's open projects to another Manager before disabling the account or changing its role.",
    );
}

import type { PrismaClient } from "../generated/prisma/client";
import { authorizeRequest } from "./authorization";
import { AccountError } from "./access-error";
import { createAuth } from "./auth-config";
import { primaryRole } from "./roles";
import { requireManagerTransfer } from "./projects";
import { stopWorkSessions } from "./work-session-control";
import { requireResponsibilitiesResolved } from "./task-responsibilities";
import {
  teamSchema,
  membershipSchema,
  roleChangeSchema,
} from "./team-validation";

export async function saveTeam(
  db: PrismaClient,
  headers: Headers,
  input: unknown,
  id?: string,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const actor = await authorizeRequest(tx, headers, "teams:manage");
      const parsed = teamSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          "Provide a team name (up to 80 characters) and description (up to 1,000 characters).",
        );
      const data = {
        ...parsed.data,
        nameKey: parsed.data.name.normalize("NFKC").toLowerCase(),
      };
      const previous = id ? await tx.team.findUnique({ where: { id } }) : null;
      if (id && !previous) throw new AccountError(404, "Team not found.");
      const team = id
        ? await tx.team.update({ where: { id }, data })
        : await tx.team.create({ data });
      if (
        !previous ||
        previous.name !== team.name ||
        previous.description !== team.description ||
        previous.active !== team.active
      ) {
        await tx.adminActivity.create({
          data: {
            actorId: actor.id,
            teamId: team.id,
            action: !previous
              ? "team_created"
              : previous.active && !team.active
                ? "team_deactivated"
                : !previous.active && team.active
                  ? "team_reactivated"
                  : "team_updated",
            details: {
              previousName: previous?.name ?? null,
              name: team.name,
              previousActive: previous?.active ?? null,
              active: team.active,
              previousDescription: previous?.description ?? null,
              description: team.description,
            },
          },
        });
      }
      return { id: team.id };
    },
    { timeout: 15000 },
  );
}

export async function changeMembership(
  db: PrismaClient,
  headers: Headers,
  teamId: string,
  input: unknown,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const actor = await authorizeRequest(tx, headers, "memberships:manage");
      const parsed = membershipSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(
          400,
          "Choose a user and a valid membership action.",
        );
      const { action, userId } = parsed.data;
      const team = await tx.team.findUnique({ where: { id: teamId } });
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!team || !user)
        throw new AccountError(404, "Team or account not found.");
      if (action === "add") {
        if (!team.active || user.banned)
          throw new AccountError(
            409,
            "Add members only to active teams using active accounts.",
          );
        await tx.teamMembership.create({ data: { teamId, userId } });
      } else {
        const removed = await tx.teamMembership.deleteMany({
          where: { teamId, userId },
        });
        if (!removed.count)
          throw new AccountError(404, "Membership not found.");
      }
      await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          teamId,
          subjectUserId: userId,
          action: action === "add" ? "member_added" : "member_removed",
          details: {},
        },
      });
      return { id: teamId };
    },
    { timeout: 15000 },
  );
}

export async function changeOperationalRole(
  db: PrismaClient,
  headers: Headers,
  userId: string,
  input: unknown,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const actor = await authorizeRequest(tx, headers, "roles:assign");
      const parsed = roleChangeSchema.safeParse(input);
      if (!parsed.success)
        throw new AccountError(400, "Choose a valid operational role.");
      const target = await tx.user.findUnique({ where: { id: userId } });
      if (!target) throw new AccountError(404, "Account not found.");
      const previousRole = primaryRole(target);
      const nextRole = parsed.data.role;
      if (previousRole === nextRole) return { id: userId };
      if (nextRole === "administrator" || nextRole === "department_head")
        await requireResponsibilitiesResolved(tx, userId);
      if (previousRole === "manager" && nextRole !== "manager")
        await requireManagerTransfer(tx, userId);
      if (
        target.role === "admin" &&
        !target.banned &&
        nextRole !== "administrator" &&
        (await tx.user.count({ where: { role: "admin", banned: false } })) <= 1
      )
        throw new AccountError(
          409,
          "The last active administrator cannot be demoted.",
        );
      if (nextRole === "administrator" || nextRole === "department_head")
        await stopWorkSessions(
          tx,
          actor.id,
          { employeeId: userId },
          "Operational role no longer permits time recording.",
        );
      await tx.user.update({
        where: { id: userId },
        data: {
          operationalRole: nextRole === "administrator" ? "employee" : nextRole,
        },
      });
      // Better Auth remains the only source of administrator capability. Its
      // server API is used within this transaction, never exposed directly.
      await createAuth(tx).api.setRole({
        headers,
        body: { userId, role: nextRole === "administrator" ? "admin" : "user" },
      });
      await tx.adminActivity.create({
        data: {
          actorId: actor.id,
          subjectUserId: userId,
          action: "role_changed",
          details: { previousRole, role: nextRole },
        },
      });
      return { id: userId };
    },
    { timeout: 15000 },
  );
}

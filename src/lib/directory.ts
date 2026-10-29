import type { Prisma } from "../generated/prisma/client";
import type { Database } from "./authorization";
import { hasPermission, type RolePrincipal } from "./roles";

export const adminUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  operationalRole: true,
  banned: true,
  memberships: {
    select: { team: { select: { id: true, name: true, active: true } } },
  },
} satisfies Prisma.UserSelect;
export type AdminUserRow = Prisma.UserGetPayload<{
  select: typeof adminUserSelect;
}>;
export async function listAdminUsers(db: Database, search: URLSearchParams) {
  const role = search.get("role") ?? "";
  const teamId = search.get("team") ?? "";
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(search.get("page")) || 1)),
  );
  const where: Prisma.UserWhereInput = {
    ...(role === "administrator"
      ? { role: "admin" }
      : ["employee", "manager", "department_head"].includes(role)
        ? {
            role: "user",
            operationalRole: role as "employee" | "manager" | "department_head",
          }
        : {}),
    ...(teamId ? { memberships: { some: { teamId } } } : {}),
  };
  const users = await db.user.findMany({
    where,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: (page - 1) * 25,
    take: 26,
    select: adminUserSelect,
  });
  return { users: users.slice(0, 25), hasMore: users.length > 25 };
}

export async function listTeams(
  db: Database,
  user: RolePrincipal & { id: string },
) {
  return db.team.findMany({
    where: hasPermission(user, "directory:all")
      ? {}
      : { members: { some: { userId: user.id } } },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      active: true,
      createdAt: true,
      updatedAt: true,
      members: {
        where: hasPermission(user, "memberships:manage")
          ? {}
          : { user: { banned: false } },
        orderBy: { user: { name: "asc" } },
        select: {
          user: {
            select: { id: true, name: true, role: true, operationalRole: true },
          },
        },
      },
    },
  });
}
export type TeamRow = Awaited<ReturnType<typeof listTeams>>[number];

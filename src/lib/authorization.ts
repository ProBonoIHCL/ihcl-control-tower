import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { createAuth } from "./auth-config";
import { AccountError } from "./access-error";
import { hasPermission, type Permission } from "./roles";

export type Database = PrismaClient | Prisma.TransactionClient;
export async function authorizeRequest(
  db: Database,
  headers: Headers,
  permission: Permission = "workspace:view",
) {
  const session = await createAuth(db).api.getSession({
    headers,
    query: { disableCookieCache: true },
  });
  if (!session) throw new AccountError(401, "Sign in to continue.");
  // Always read current role and status. Neither cookies nor client state grants authority.
  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user || user.banned) throw new AccountError(401, "Sign in to continue.");
  if (!hasPermission(user, permission))
    throw new AccountError(403, "Administrator access required.");
  return user;
}

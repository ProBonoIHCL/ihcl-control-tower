import type { PrismaClient } from "../generated/prisma/client";
import { createAuth } from "./auth-config";
import { createUserSchema, accountActionSchema } from "./auth-validation";

export class AccountError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Account administration is serialized so simultaneous requests cannot remove
// the final active administrator or race the initial bootstrap.
export async function bootstrapAdministrator(db: PrismaClient, input: unknown) {
  const data = createUserSchema.parse(input);
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      if (await tx.user.count({ where: { role: "admin" } }))
        throw new AccountError(
          409,
          "An administrator already exists. Bootstrap is unavailable.",
        );
      if (await tx.user.findUnique({ where: { email: data.email } }))
        throw new AccountError(
          409,
          "That account already exists. Bootstrap never promotes existing accounts.",
        );
      const result = await createAuth(tx).api.createUser({
        body: { ...data, role: "admin" },
      });
      return { id: result.user.id, email: result.user.email };
    },
    { timeout: 15000 },
  );
}

export async function administerAccount(
  db: PrismaClient,
  headers: Headers,
  operation:
    | { kind: "create"; input: unknown }
    | { kind: "update"; userId: string; input: unknown },
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72819002)`;
      const auth = createAuth(tx);
      const session = await auth.api.getSession({
        headers,
        query: { disableCookieCache: true },
      });
      if (!session || session.user.banned)
        throw new AccountError(401, "Sign in to continue.");
      if (session.user.role !== "admin")
        throw new AccountError(403, "Administrator access required.");
      if (operation.kind === "create") {
        const data = createUserSchema.safeParse(operation.input);
        if (!data.success)
          throw new AccountError(
            400,
            "Enter a name, valid email and a password of 12–128 characters.",
          );
        const result = await auth.api.createUser({ headers, body: data.data });
        return { id: result.user.id };
      }
      const data = accountActionSchema.safeParse(operation.input);
      if (!data.success)
        throw new AccountError(
          400,
          "Invalid account action or password. Use 12–128 characters.",
        );
      const target = await tx.user.findUnique({
        where: { id: operation.userId },
      });
      if (!target) throw new AccountError(404, "Account not found.");
      if (data.data.action === "disable") {
        if (
          target.role === "admin" &&
          !target.banned &&
          (await tx.user.count({ where: { role: "admin", banned: false } })) <=
            1
        )
          throw new AccountError(
            409,
            "The last active administrator cannot be disabled.",
          );
        if (target.id === session.user.id)
          throw new AccountError(409, "You cannot disable your own account.");
        await auth.api.banUser({
          headers,
          body: {
            userId: target.id,
            banReason: "Account disabled by administrator",
          },
        });
      } else if (data.data.action === "reactivate") {
        await auth.api.unbanUser({ headers, body: { userId: target.id } });
      } else {
        await auth.api.setUserPassword({
          headers,
          body: { userId: target.id, newPassword: data.data.password },
        });
        await auth.api.revokeUserSessions({
          headers,
          body: { userId: target.id },
        });
      }
      return { id: target.id };
    },
    { timeout: 15000 },
  );
}

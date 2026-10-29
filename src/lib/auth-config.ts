import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { admin } from "better-auth/plugins/admin";
import { createAccessControl } from "better-auth/plugins/access";
import type { PrismaClient, Prisma } from "../generated/prisma/client";
import { readAuthEnvironment } from "./auth-environment";

const access = createAccessControl({
  user: ["create", "list", "ban", "set-password", "set-role"],
  session: ["revoke"],
} as const);

// This factory also allows CLI bootstrap and isolated real-database tests to use
// the same library configuration. No CLI-only capability is exported over HTTP.
export function createAuth(
  database: PrismaClient | Prisma.TransactionClient,
  source = process.env,
) {
  const env = readAuthEnvironment(source);
  return betterAuth({
    appName: "IHCL S&S Control Tower",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [env.BETTER_AUTH_URL],
    database: prismaAdapter(database, { provider: "postgresql" }),
    user: {
      additionalFields: {
        operationalRole: {
          type: ["employee", "manager", "department_head"],
          required: true,
          defaultValue: "employee",
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 10 } },
    },
    advanced: {
      useSecureCookies: env.BETTER_AUTH_URL.startsWith("https:"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
    logger: { disabled: true },
    plugins: [
      admin({
        defaultRole: "user",
        adminRoles: ["admin"],
        ac: access,
        roles: {
          admin: access.newRole({
            user: ["create", "list", "ban", "set-password", "set-role"],
            session: ["revoke"],
          }),
          user: access.newRole({ user: [], session: [] }),
        },
        bannedUserMessage:
          "Unable to sign in. Check your credentials or contact your administrator.",
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

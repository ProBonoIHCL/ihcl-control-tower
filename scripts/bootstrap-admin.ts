import "dotenv/config";
import { input, password } from "@inquirer/prompts";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { readEnvironment } from "../src/lib/env";
import { bootstrapAdministrator, AccountError } from "../src/lib/account-admin";
import { createUserSchema } from "../src/lib/auth-validation";

const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: readEnvironment(process.env).DATABASE_URL,
  }),
});
try {
  if (!process.stdin.isTTY)
    throw new Error(
      "Bootstrap requires an interactive local terminal. Credentials must not be passed as command-line arguments.",
    );
  if (await db.user.count({ where: { role: "admin" } }))
    throw new AccountError(
      409,
      "An administrator already exists. Bootstrap is unavailable.",
    );
  const name = await input({ message: "Administrator name:" });
  const email = await input({ message: "Administrator email:" });
  const credential = await password({
    message: "Password (12–128 characters):",
    mask: "*",
  });
  const confirmation = await password({
    message: "Confirm password:",
    mask: "*",
  });
  if (credential !== confirmation)
    throw new AccountError(400, "Passwords do not match.");
  const data = createUserSchema.safeParse({
    name,
    email,
    password: credential,
  });
  if (!data.success)
    throw new AccountError(
      400,
      "Provide a name, valid email and a 12–128 character password.",
    );
  await bootstrapAdministrator(db, data.data);
  console.log(
    "Administrator created. Sign in at the configured BETTER_AUTH_URL. No password was printed or saved in plaintext.",
  );
} catch (error) {
  console.error(
    error instanceof AccountError
      ? error.message
      : "Bootstrap failed. Check configuration, database connectivity and the interactive terminal. No account was overwritten.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

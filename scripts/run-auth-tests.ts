import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { Client } from "pg";
import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { readEnvironment } from "../src/lib/env";
import { bootstrapAdministrator } from "../src/lib/account-admin";
import { createAuth } from "../src/lib/auth-config";

const mode = process.argv[2];
assert(
  mode === "integration" || mode === "browser",
  "Choose integration or browser tests.",
);
const url = new URL(readEnvironment(process.env).DATABASE_URL);
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
  "Tests require this project's local PostgreSQL service.",
);
assert.equal(
  url.pathname,
  "/ihcl_ss_control_tower",
  "Tests must start from this project's local database configuration.",
);
const databaseName = `ihcl_ss_m02_test_${process.pid}_${randomBytes(4).toString("hex")}`;
const control = new Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 3000,
});
await control.connect();
let created = false;
let db: PrismaClient | undefined;

function run(args: string[], env: NodeJS.ProcessEnv) {
  return new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      stdio: "inherit",
      env,
      windowsHide: true,
    });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

try {
  // Name is generated locally from a fixed prefix, numeric PID and hex bytes.
  await control.query(`CREATE DATABASE "${databaseName}"`);
  created = true;
  url.pathname = `/${databaseName}`;
  process.env.DATABASE_URL = url.toString();
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:3100";
  process.env.BETTER_AUTH_SECRET = randomBytes(48).toString("hex");
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  const migrationCode = await run(
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    process.env,
  );
  assert.equal(migrationCode, 0, "Test database migrations failed.");
  if (mode === "browser") {
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
    process.env.E2E_PASSWORD = randomBytes(24).toString("hex");
    process.env.E2E_ADMIN_EMAIL = "admin@control-tower.test";
    process.env.E2E_USER_EMAIL = "user@control-tower.test";
    await bootstrapAdministrator(db, {
      name: "Test Administrator",
      email: process.env.E2E_ADMIN_EMAIL,
      password: process.env.E2E_PASSWORD,
    });
    await createAuth(db).api.createUser({
      body: {
        name: "Test User",
        email: process.env.E2E_USER_EMAIL,
        password: process.env.E2E_PASSWORD,
      },
    });
    for (const [key, name, role] of [
      ["E2E_MANAGER_EMAIL", "Test Manager", "manager"],
      ["E2E_OTHER_MANAGER_EMAIL", "Transfer Manager", "manager"],
      ["E2E_HEAD_EMAIL", "Test Department Head", "department_head"],
      ["E2E_SECOND_EMPLOYEE_EMAIL", "Second Employee", "employee"],
    ] as const) {
      process.env[key] = `${key.toLowerCase()}@control-tower.test`;
      const result = await createAuth(db).api.createUser({
        body: {
          name,
          email: process.env[key]!,
          password: process.env.E2E_PASSWORD,
        },
      });
      await db.user.update({
        where: { id: result.user.id },
        data: { operationalRole: role },
      });
    }
  }
  process.exitCode = await run(
    mode === "browser"
      ? [
          "node_modules/@playwright/test/cli.js",
          "test",
          ...process.argv.slice(3),
        ]
      : [
          "node_modules/vitest/vitest.mjs",
          "run",
          "--config",
          "vitest.auth.config.ts",
        ],
    process.env,
  );
} finally {
  await db?.$disconnect();
  if (created)
    await control.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
  await control.end();
  console.log(
    "Temporary authentication test database removed. The application database was not seeded or cleared.",
  );
}

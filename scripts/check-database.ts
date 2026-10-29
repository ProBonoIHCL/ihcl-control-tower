import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { readEnvironment } from "../src/lib/env";

const { DATABASE_URL } = readEnvironment(process.env);
// Guard this optional integration command against accidental remote execution.
const hostname = new URL(DATABASE_URL).hostname;
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(hostname),
  "Integration checks require a local database.",
);
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: DATABASE_URL,
    connectionTimeoutMillis: 2000,
  }),
});
try {
  const rows = await db.$queryRaw<
    Array<{ result: number }>
  >`SELECT 1 AS result`;
  assert.equal(rows[0].result, 1);
  const migrations = await db.$queryRaw<
    Array<{ migration_name: string }>
  >`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  assert(
    migrations.some((row) => row.migration_name === "20261029000000_baseline"),
    "Baseline migration must be applied.",
  );
} finally {
  await db.$disconnect();
}

async function verifyEndpoint(connectionUrl: string, expected: 200 | 503) {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const address = socket.address();
  assert(address && typeof address !== "string");
  const port = address.port;
  await new Promise<void>((resolve, reject) =>
    socket.close((error) => (error ? reject(error) : resolve())),
  );
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      env: {
        ...process.env,
        DATABASE_URL: connectionUrl,
        NEXT_TELEMETRY_DISABLED: "1",
      },
      stdio: "ignore",
      windowsHide: true,
    },
  );
  const exited = once(child, "exit");
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        await fetch(`http://127.0.0.1:${port}/`, {
          signal: AbortSignal.timeout(1000),
        });
        ready = true;
        break;
      } catch {
        await delay(250);
      }
    }
    assert(ready, "Production server did not start. Run npm run build first.");
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, expected);
    assert.deepEqual(await response.json(), {
      status: expected === 200 ? "ok" : "unavailable",
    });
  } finally {
    child.kill();
    await exited;
  }
}

await verifyEndpoint(DATABASE_URL, 200);
await verifyEndpoint("postgresql://test:test@127.0.0.1:1/unavailable", 503);
console.log(
  "PASS: real SQL probe, applied baseline, HTTP 200 with PostgreSQL and HTTP 503 with an unreachable database.",
);

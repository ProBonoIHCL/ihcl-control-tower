import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { readEnvironment } from "@/lib/env";

const globalDatabase = globalThis as unknown as { database?: PrismaClient };

// Development keeps one client on globalThis across hot reloads and across the
// separate server bundles (pages, route handlers). A client created before
// `prisma generate` lacks newly added models; detect that by the schema, not by
// class identity (each bundle has its own copy of the class), and replace it.
function supportsCurrentSchema(client: PrismaClient) {
  return Object.values(Prisma.ModelName).every(
    (model) => model.charAt(0).toLowerCase() + model.slice(1) in client,
  );
}

export function getDatabase() {
  if (
    globalDatabase.database &&
    !supportsCurrentSchema(globalDatabase.database)
  )
    globalDatabase.database = undefined;
  if (!globalDatabase.database) {
    const { DATABASE_URL } = readEnvironment(process.env);
    const adapter = new PrismaPg({
      connectionString: DATABASE_URL,
      connectionTimeoutMillis: 2000,
      query_timeout: 2000,
      statement_timeout: 2000,
      max: 3,
    });
    globalDatabase.database = new PrismaClient({ adapter });
  }
  return globalDatabase.database;
}

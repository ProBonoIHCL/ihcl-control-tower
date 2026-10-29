import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { readEnvironment } from "@/lib/env";

const globalDatabase = globalThis as unknown as { database?: PrismaClient };

export function getDatabase() {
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

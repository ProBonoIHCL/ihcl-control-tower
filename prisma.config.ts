import "dotenv/config";
import { defineConfig } from "prisma/config";
import { readEnvironment } from "./src/lib/env";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Client generation and frontend builds do not need database credentials.
  // Migration commands will fail clearly if DATABASE_URL has not been supplied.
  datasource: {
    url: process.env.DATABASE_URL
      ? readEnvironment(process.env).DATABASE_URL
      : undefined,
  },
});

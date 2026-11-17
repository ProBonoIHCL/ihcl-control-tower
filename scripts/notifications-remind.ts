// Daily deadline reminders: npm run notifications:remind
// Idempotent and safe to run concurrently; schedule once per day (see README).
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { readEnvironment } from "../src/lib/env";
import { generateDeadlineReminders } from "../src/lib/deadline-reminders";

const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: readEnvironment(process.env).DATABASE_URL,
  }),
});
try {
  const result = await generateDeadlineReminders(db);
  console.log(
    `Deadline reminders for ${result.date} (organization time): ${result.considered} task deadlines in window, ${result.created} new notifications.`,
  );
} catch (error) {
  console.error(
    "Deadline reminders failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

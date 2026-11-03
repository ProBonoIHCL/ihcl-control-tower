-- CreateEnum
CREATE TYPE "BlockerType" AS ENUM ('information', 'clarification', 'another_person', 'external_dependency', 'other');

-- CreateEnum
CREATE TYPE "BlockerStatus" AS ENUM ('open', 'resolved');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAction" ADD VALUE 'blocker_reported';
ALTER TYPE "AdminAction" ADD VALUE 'blocker_resolver_changed';
ALTER TYPE "AdminAction" ADD VALUE 'blocker_resolved';
ALTER TYPE "AdminAction" ADD VALUE 'blocker_resolver_unavailable';

-- CreateTable
CREATE TABLE "taskBlocker" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "type" "BlockerType" NOT NULL,
    "reason" TEXT NOT NULL,
    "resolverId" TEXT NOT NULL,
    "resolverUnavailableAt" TIMESTAMPTZ(3),
    "reportedById" TEXT NOT NULL,
    "reportedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "BlockerStatus" NOT NULL DEFAULT 'open',
    "resolutionNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "taskBlocker_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "taskBlocker_taskId_reportedAt_idx" ON "taskBlocker"("taskId", "reportedAt");

-- CreateIndex
CREATE INDEX "taskBlocker_resolverId_status_idx" ON "taskBlocker"("resolverId", "status");

-- AddForeignKey
ALTER TABLE "taskBlocker" ADD CONSTRAINT "taskBlocker_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskBlocker" ADD CONSTRAINT "taskBlocker_resolverId_fkey" FOREIGN KEY ("resolverId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskBlocker" ADD CONSTRAINT "taskBlocker_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskBlocker" ADD CONSTRAINT "taskBlocker_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One actionable blocker, even for writes outside the application lock.
CREATE UNIQUE INDEX "taskBlocker_one_open_per_task" ON "taskBlocker" ("taskId") WHERE "status" = 'open';
ALTER TABLE "taskBlocker" ADD CONSTRAINT "taskBlocker_reason_check" CHECK (length(btrim("reason")) BETWEEN 1 AND 3000);
ALTER TABLE "taskBlocker" ADD CONSTRAINT "taskBlocker_resolution_check" CHECK (
  ("status" = 'open' AND "resolutionNote" IS NULL AND "resolvedById" IS NULL AND "resolvedAt" IS NULL)
  OR ("status" = 'resolved' AND "resolutionNote" IS NOT NULL AND length(btrim("resolutionNote")) BETWEEN 1 AND 3000 AND "resolvedById" IS NOT NULL AND "resolvedAt" IS NOT NULL AND "resolvedAt" >= "reportedAt")
);

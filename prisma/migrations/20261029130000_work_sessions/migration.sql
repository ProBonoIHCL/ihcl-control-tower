-- CreateEnum
CREATE TYPE "WorkSessionState" AS ENUM ('running', 'paused', 'stopped');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAction" ADD VALUE 'work_session_started';
ALTER TYPE "AdminAction" ADD VALUE 'work_session_paused';
ALTER TYPE "AdminAction" ADD VALUE 'work_session_resumed';
ALTER TYPE "AdminAction" ADD VALUE 'work_session_stopped';
ALTER TYPE "AdminAction" ADD VALUE 'work_session_auto_stopped';
ALTER TYPE "AdminAction" ADD VALUE 'time_corrected';

-- AlterTable
ALTER TABLE "adminActivity" ADD COLUMN     "workSessionId" TEXT;

-- CreateTable
CREATE TABLE "workSession" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "startRequestId" TEXT NOT NULL,
    "state" "WorkSessionState" NOT NULL DEFAULT 'running',
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "stoppedAt" TIMESTAMPTZ(3),
    "stopReason" TEXT,
    "recordedMilliseconds" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workInterval" (
    "id" TEXT NOT NULL,
    "workSessionId" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "workInterval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timeCorrection" (
    "id" TEXT NOT NULL,
    "workSessionId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "previousMilliseconds" BIGINT NOT NULL,
    "correctedMilliseconds" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timeCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workSession_startRequestId_key" ON "workSession"("startRequestId");

-- CreateIndex
CREATE INDEX "workSession_taskId_startedAt_idx" ON "workSession"("taskId", "startedAt");

-- CreateIndex
CREATE INDEX "workSession_employeeId_startedAt_idx" ON "workSession"("employeeId", "startedAt");

-- CreateIndex
CREATE INDEX "workInterval_workSessionId_startedAt_idx" ON "workInterval"("workSessionId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "timeCorrection_workSessionId_revision_key" ON "timeCorrection"("workSessionId", "revision");

-- CreateIndex
CREATE INDEX "adminActivity_workSessionId_createdAt_idx" ON "adminActivity"("workSessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_workSessionId_fkey" FOREIGN KEY ("workSessionId") REFERENCES "workSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workSession" ADD CONSTRAINT "workSession_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workSession" ADD CONSTRAINT "workSession_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workInterval" ADD CONSTRAINT "workInterval_workSessionId_fkey" FOREIGN KEY ("workSessionId") REFERENCES "workSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timeCorrection" ADD CONSTRAINT "timeCorrection_workSessionId_fkey" FOREIGN KEY ("workSessionId") REFERENCES "workSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timeCorrection" ADD CONSTRAINT "timeCorrection_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Paused work also reserves the employee's only nonterminal session.
CREATE UNIQUE INDEX "workSession_one_active_per_employee" ON "workSession"("employeeId") WHERE "state" IN ('running', 'paused');
CREATE UNIQUE INDEX "workInterval_one_open_per_session" ON "workInterval"("workSessionId") WHERE "endedAt" IS NULL;
ALTER TABLE "workSession" ADD CONSTRAINT "workSession_duration_valid" CHECK ("recordedMilliseconds" >= 0 AND "version" > 0);
ALTER TABLE "workSession" ADD CONSTRAINT "workSession_stop_consistent" CHECK (
  ("state" = 'stopped' AND "stoppedAt" IS NOT NULL AND "stoppedAt" >= "startedAt" AND char_length(btrim(COALESCE("stopReason", ''))) > 0)
  OR ("state" <> 'stopped' AND "stoppedAt" IS NULL AND "stopReason" IS NULL)
);
ALTER TABLE "workInterval" ADD CONSTRAINT "workInterval_nonnegative" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
ALTER TABLE "timeCorrection" ADD CONSTRAINT "timeCorrection_valid" CHECK ("revision" > 1 AND "previousMilliseconds" >= 0 AND "correctedMilliseconds" >= 0 AND char_length(btrim("reason")) BETWEEN 1 AND 1000);

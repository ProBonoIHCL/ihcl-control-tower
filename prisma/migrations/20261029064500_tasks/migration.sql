-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('open', 'cancelled');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAction" ADD VALUE 'task_created';
ALTER TYPE "AdminAction" ADD VALUE 'subtask_created';
ALTER TYPE "AdminAction" ADD VALUE 'task_updated';
ALTER TYPE "AdminAction" ADD VALUE 'task_cancelled';

-- AlterTable
ALTER TABLE "adminActivity" ADD COLUMN     "taskId" TEXT;

-- CreateTable
CREATE TABLE "task" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "parentTaskId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "priority" "TaskPriority" NOT NULL DEFAULT 'medium',
    "dueDate" DATE,
    "estimatedHours" DECIMAL(7,2),
    "status" "TaskStatus" NOT NULL DEFAULT 'open',
    "cancellationReason" TEXT,
    "creatorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "task_projectId_status_dueDate_idx" ON "task"("projectId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "task_projectId_priority_idx" ON "task"("projectId", "priority");

-- CreateIndex
CREATE INDEX "task_milestoneId_projectId_status_idx" ON "task"("milestoneId", "projectId", "status");

-- CreateIndex
CREATE INDEX "task_parentTaskId_projectId_status_idx" ON "task"("parentTaskId", "projectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "task_id_projectId_key" ON "task"("id", "projectId");

-- CreateIndex
CREATE INDEX "adminActivity_taskId_createdAt_idx" ON "adminActivity"("taskId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "milestone_id_projectId_key" ON "milestone"("id", "projectId");

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_milestoneId_projectId_fkey" FOREIGN KEY ("milestoneId", "projectId") REFERENCES "milestone"("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_parentTaskId_projectId_fkey" FOREIGN KEY ("parentTaskId", "projectId") REFERENCES "task"("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep simple row invariants at the database boundary as well as in validation.
ALTER TABLE "task" ADD CONSTRAINT "task_not_self_parent" CHECK ("parentTaskId" IS NULL OR "parentTaskId" <> "id");
ALTER TABLE "task" ADD CONSTRAINT "task_positive_estimate" CHECK ("estimatedHours" IS NULL OR ("estimatedHours" > 0 AND "estimatedHours" <= 10000));
ALTER TABLE "task" ADD CONSTRAINT "task_valid_title" CHECK (char_length(btrim("title")) BETWEEN 1 AND 160);
ALTER TABLE "task" ADD CONSTRAINT "task_cancellation_reason" CHECK ("status" <> 'cancelled' OR char_length(btrim(COALESCE("cancellationReason", ''))) > 0);

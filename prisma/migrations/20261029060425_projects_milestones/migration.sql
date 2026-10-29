-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('planned', 'active', 'on_hold', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('planned', 'in_progress', 'completed', 'cancelled');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAction" ADD VALUE 'project_created';
ALTER TYPE "AdminAction" ADD VALUE 'project_updated';
ALTER TYPE "AdminAction" ADD VALUE 'project_status_changed';
ALTER TYPE "AdminAction" ADD VALUE 'project_manager_transferred';
ALTER TYPE "AdminAction" ADD VALUE 'project_member_added';
ALTER TYPE "AdminAction" ADD VALUE 'project_member_removed';
ALTER TYPE "AdminAction" ADD VALUE 'milestone_created';
ALTER TYPE "AdminAction" ADD VALUE 'milestone_updated';
ALTER TYPE "AdminAction" ADD VALUE 'milestone_completed';
ALTER TYPE "AdminAction" ADD VALUE 'milestone_cancelled';
ALTER TYPE "AdminAction" ADD VALUE 'milestones_reordered';

-- AlterTable
ALTER TABLE "adminActivity" ADD COLUMN     "milestoneId" TEXT,
ADD COLUMN     "projectId" TEXT;

-- CreateTable
CREATE TABLE "project" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "managerId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "startDate" DATE,
    "targetDate" DATE NOT NULL,
    "status" "ProjectStatus" NOT NULL DEFAULT 'planned',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projectMembership" (
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "projectMembership_pkey" PRIMARY KEY ("projectId","userId")
);

-- CreateTable
CREATE TABLE "milestone" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "targetDate" DATE NOT NULL,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'planned',
    "acceptanceCriteria" TEXT NOT NULL DEFAULT '',
    "required" BOOLEAN NOT NULL DEFAULT true,
    "cancellationReason" TEXT,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "milestone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_managerId_status_idx" ON "project"("managerId", "status");

-- CreateIndex
CREATE INDEX "project_status_targetDate_idx" ON "project"("status", "targetDate");

-- CreateIndex
CREATE INDEX "projectMembership_userId_removedAt_idx" ON "projectMembership"("userId", "removedAt");

-- CreateIndex
CREATE INDEX "milestone_projectId_position_idx" ON "milestone"("projectId", "position");

-- CreateIndex
CREATE INDEX "adminActivity_projectId_createdAt_idx" ON "adminActivity"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project" ADD CONSTRAINT "project_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project" ADD CONSTRAINT "project_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projectMembership" ADD CONSTRAINT "projectMembership_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projectMembership" ADD CONSTRAINT "projectMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('unassigned', 'pending_acceptance', 'accepted', 'rejected');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAction" ADD VALUE 'task_assigned';
ALTER TYPE "AdminAction" ADD VALUE 'assignment_accepted';
ALTER TYPE "AdminAction" ADD VALUE 'assignment_rejected';
ALTER TYPE "AdminAction" ADD VALUE 'task_reassigned';
ALTER TYPE "AdminAction" ADD VALUE 'assignment_returned';
ALTER TYPE "AdminAction" ADD VALUE 'reviewer_changed';

-- AlterTable
ALTER TABLE "task" ADD COLUMN     "acknowledgedAt" TIMESTAMP(3),
ADD COLUMN     "assignedAt" TIMESTAMP(3),
ADD COLUMN     "assignedById" TEXT,
ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "assignmentStatus" "AssignmentStatus" NOT NULL DEFAULT 'unassigned',
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "reviewerId" TEXT;

-- CreateIndex
CREATE INDEX "task_assigneeId_assignmentStatus_assignedAt_idx" ON "task"("assigneeId", "assignmentStatus", "assignedAt");

-- CreateIndex
CREATE INDEX "task_reviewerId_status_idx" ON "task"("reviewerId", "status");

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "task" ADD CONSTRAINT "task_no_self_review" CHECK ("assigneeId" IS NULL OR "reviewerId" IS NULL OR "assigneeId" <> "reviewerId");
ALTER TABLE "task" ADD CONSTRAINT "task_assignment_state" CHECK (
  ("assignmentStatus" = 'unassigned' AND "assigneeId" IS NULL AND "reviewerId" IS NULL AND "assignedById" IS NULL AND "assignedAt" IS NULL AND "acknowledgedAt" IS NULL AND "rejectionReason" IS NULL)
  OR ("assignmentStatus" IN ('pending_acceptance', 'accepted', 'rejected') AND "assigneeId" IS NOT NULL AND "reviewerId" IS NOT NULL AND "assignedById" IS NOT NULL AND "assignedAt" IS NOT NULL AND
    (("assignmentStatus" = 'pending_acceptance' AND "acknowledgedAt" IS NULL AND "rejectionReason" IS NULL)
    OR ("assignmentStatus" = 'accepted' AND "acknowledgedAt" IS NOT NULL AND "rejectionReason" IS NULL)
    OR ("assignmentStatus" = 'rejected' AND "acknowledgedAt" IS NOT NULL AND char_length(btrim(COALESCE("rejectionReason", ''))) > 0)))
);
ALTER TABLE "task" ADD CONSTRAINT "task_cancelled_no_assignment" CHECK ("status" <> 'cancelled' OR "assignmentStatus" = 'unassigned');

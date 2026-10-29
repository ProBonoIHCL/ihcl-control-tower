-- CreateEnum
CREATE TYPE "SubmissionDecision" AS ENUM ('approved', 'changes_requested');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAction" ADD VALUE 'reviewer_unavailable';
ALTER TYPE "AdminAction" ADD VALUE 'task_started';
ALTER TYPE "AdminAction" ADD VALUE 'task_progress';
ALTER TYPE "AdminAction" ADD VALUE 'task_submitted';
ALTER TYPE "AdminAction" ADD VALUE 'task_changes_requested';
ALTER TYPE "AdminAction" ADD VALUE 'task_resumed';
ALTER TYPE "AdminAction" ADD VALUE 'task_completed';
ALTER TYPE "AdminAction" ADD VALUE 'task_reopened';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TaskStatus" ADD VALUE 'in_progress';
ALTER TYPE "TaskStatus" ADD VALUE 'in_review';
ALTER TYPE "TaskStatus" ADD VALUE 'changes_requested';
ALTER TYPE "TaskStatus" ADD VALUE 'completed';

-- AlterTable
ALTER TABLE "task" ADD COLUMN     "completedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "taskSubmission" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "deliverableUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" "SubmissionDecision",
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "invalidatedAt" TIMESTAMP(3),
    "invalidationReason" TEXT,

    CONSTRAINT "taskSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "taskSubmission_taskId_createdAt_idx" ON "taskSubmission"("taskId", "createdAt");

-- AddForeignKey
ALTER TABLE "taskSubmission" ADD CONSTRAINT "taskSubmission_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskSubmission" ADD CONSTRAINT "taskSubmission_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskSubmission" ADD CONSTRAINT "taskSubmission_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskSubmission" ADD CONSTRAINT "taskSubmission_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Accepted work may temporarily have no reviewer after emergency access removal.
-- The workflow routes those tasks to their current project Manager for resolution.
ALTER TABLE "task" DROP CONSTRAINT "task_assignment_state";
ALTER TABLE "task" ADD CONSTRAINT "task_assignment_state" CHECK (
  ("assignmentStatus" = 'unassigned' AND "assigneeId" IS NULL AND "reviewerId" IS NULL AND "assignedById" IS NULL AND "assignedAt" IS NULL AND "acknowledgedAt" IS NULL AND "rejectionReason" IS NULL)
  OR ("assignmentStatus" IN ('pending_acceptance', 'accepted', 'rejected') AND "assigneeId" IS NOT NULL AND "assignedById" IS NOT NULL AND "assignedAt" IS NOT NULL AND
    (("assignmentStatus" = 'pending_acceptance' AND "reviewerId" IS NOT NULL AND "acknowledgedAt" IS NULL AND "rejectionReason" IS NULL)
    OR ("assignmentStatus" = 'accepted' AND "acknowledgedAt" IS NOT NULL AND "rejectionReason" IS NULL)
    OR ("assignmentStatus" = 'rejected' AND "reviewerId" IS NOT NULL AND "acknowledgedAt" IS NOT NULL AND char_length(btrim(COALESCE("rejectionReason", ''))) > 0)))
);
ALTER TABLE "task" ADD CONSTRAINT "task_completed_timestamp" CHECK (("status"::text = 'completed') = ("completedAt" IS NOT NULL));
ALTER TABLE "task" ADD CONSTRAINT "task_execution_accepted" CHECK ("status"::text NOT IN ('in_progress', 'in_review', 'changes_requested', 'completed') OR "assignmentStatus" = 'accepted');
ALTER TABLE "taskSubmission" ADD CONSTRAINT "submission_note_length" CHECK (char_length(btrim("note")) BETWEEN 1 AND 5000);
ALTER TABLE "taskSubmission" ADD CONSTRAINT "submission_no_self_review" CHECK ("authorId" <> "reviewerId" AND ("reviewedById" IS NULL OR "authorId" <> "reviewedById"));
ALTER TABLE "taskSubmission" ADD CONSTRAINT "submission_decision_consistent" CHECK (
  ("decision" IS NULL AND "reviewedById" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL)
  OR ("decision" IS NOT NULL AND "reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL AND "invalidatedAt" IS NULL AND
    ("decision" = 'approved' OR char_length(btrim("reviewNote")) > 0))
);
ALTER TABLE "taskSubmission" ADD CONSTRAINT "submission_invalidation_consistent" CHECK (
  ("invalidatedAt" IS NULL AND "invalidationReason" IS NULL)
  OR ("invalidatedAt" IS NOT NULL AND char_length(btrim(COALESCE("invalidationReason", ''))) > 0 AND "decision" IS NULL)
);

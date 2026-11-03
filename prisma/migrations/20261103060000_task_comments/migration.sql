-- AlterEnum
ALTER TYPE "AdminAction" ADD VALUE 'task_commented';

-- AlterTable
ALTER TABLE "adminActivity" ADD COLUMN     "commentId" TEXT;

-- CreateTable
CREATE TABLE "taskComment" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taskComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "taskComment_taskId_createdAt_id_idx" ON "taskComment"("taskId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "taskComment_authorId_requestId_key" ON "taskComment"("authorId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "adminActivity_commentId_key" ON "adminActivity"("commentId");

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "taskComment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskComment" ADD CONSTRAINT "taskComment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taskComment" ADD CONSTRAINT "taskComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "taskComment" ADD CONSTRAINT "taskComment_text_check" CHECK (length(btrim("text")) BETWEEN 1 AND 3000);

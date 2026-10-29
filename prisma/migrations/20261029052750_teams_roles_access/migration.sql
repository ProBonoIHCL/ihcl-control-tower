-- CreateEnum
CREATE TYPE "OperationalRole" AS ENUM ('employee', 'manager', 'department_head');

-- CreateEnum
CREATE TYPE "AdminAction" AS ENUM ('team_created', 'team_updated', 'team_deactivated', 'team_reactivated', 'member_added', 'member_removed', 'role_changed');

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "operationalRole" "OperationalRole" NOT NULL DEFAULT 'employee';

-- CreateTable
CREATE TABLE "team" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teamMembership" (
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teamMembership_pkey" PRIMARY KEY ("teamId","userId")
);

-- CreateTable
CREATE TABLE "adminActivity" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" "AdminAction" NOT NULL,
    "teamId" TEXT,
    "subjectUserId" TEXT,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adminActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_nameKey_key" ON "team"("nameKey");

-- CreateIndex
CREATE INDEX "team_active_name_idx" ON "team"("active", "name");

-- CreateIndex
CREATE INDEX "teamMembership_userId_idx" ON "teamMembership"("userId");

-- CreateIndex
CREATE INDEX "adminActivity_teamId_createdAt_idx" ON "adminActivity"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "adminActivity_subjectUserId_createdAt_idx" ON "adminActivity"("subjectUserId", "createdAt");

-- CreateIndex
CREATE INDEX "adminActivity_createdAt_idx" ON "adminActivity"("createdAt");

-- AddForeignKey
ALTER TABLE "teamMembership" ADD CONSTRAINT "teamMembership_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teamMembership" ADD CONSTRAINT "teamMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adminActivity" ADD CONSTRAINT "adminActivity_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

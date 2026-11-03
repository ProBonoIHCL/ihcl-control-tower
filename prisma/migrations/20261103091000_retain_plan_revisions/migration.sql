-- Retain a cleared personal plan's revision so a delayed older request cannot
-- recreate it. The earlier applied migration remains immutable.
ALTER TABLE "taskPlan" ALTER COLUMN "plannedDate" DROP NOT NULL;

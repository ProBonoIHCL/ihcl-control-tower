CREATE TABLE "taskPlan" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL REFERENCES "task"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "employeeId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "plannedDate" DATE NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "taskPlan_date_check" CHECK ("plannedDate" BETWEEN DATE '1900-01-01' AND DATE '9999-12-31')
);
CREATE UNIQUE INDEX "taskPlan_employeeId_taskId_key" ON "taskPlan"("employeeId", "taskId");
CREATE INDEX "taskPlan_employeeId_plannedDate_idx" ON "taskPlan"("employeeId", "plannedDate");

-- Personal intentions expire atomically with a changed assignment or terminal work.
-- Reopening/reassigning back never revives an obsolete personal plan.
CREATE FUNCTION clear_obsolete_task_plans() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."assigneeId" IS DISTINCT FROM OLD."assigneeId"
    OR NEW."assignedAt" IS DISTINCT FROM OLD."assignedAt"
    OR NEW."assignmentStatus" IN ('unassigned', 'rejected')
    OR NEW."status" IN ('completed', 'cancelled') THEN
    DELETE FROM "taskPlan" WHERE "taskId" = NEW."id";
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER task_plan_cleanup AFTER UPDATE OF "assigneeId", "assignedAt", "assignmentStatus", "status" ON "task"
  FOR EACH ROW EXECUTE FUNCTION clear_obsolete_task_plans();

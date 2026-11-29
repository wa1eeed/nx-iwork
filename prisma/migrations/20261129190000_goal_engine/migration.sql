-- Goal Engine (Master Vision §16): outcomes the workforce commits to, decomposed
-- into tasks. Progress rolls up from a metric or task completion; spend rolls up
-- from the tasks' UsageEvents; reviewGoals advances status + emits deadline events.
CREATE TYPE "GoalStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ACHIEVED', 'MISSED', 'PAUSED', 'CANCELLED');

CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ownerAgentId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "successCriteria" TEXT,
    "metricLabel" TEXT,
    "targetValue" DOUBLE PRECISION,
    "currentValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unit" TEXT,
    "deadline" TIMESTAMP(3),
    "budgetMicros" INTEGER,
    "status" "GoalStatus" NOT NULL DEFAULT 'ACTIVE',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "createdByUserId" TEXT,
    "deadlineNotifiedAt" TIMESTAMP(3),
    "achievedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Goal_companyId_idx" ON "Goal"("companyId");
CREATE INDEX "Goal_companyId_status_idx" ON "Goal"("companyId", "status");
CREATE INDEX "Goal_ownerAgentId_idx" ON "Goal"("ownerAgentId");
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_ownerAgentId_fkey" FOREIGN KEY ("ownerAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Task" ADD COLUMN "goalId" TEXT;
CREATE INDEX "Task_goalId_idx" ON "Task"("goalId");
ALTER TABLE "Task" ADD CONSTRAINT "Task_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

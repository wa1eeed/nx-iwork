-- Dynamic-recruitment Job Proposals (§5): the HR agent drafts a reviewable hire
-- spec; the owner approves/rejects; on approval the real employee is created via
-- the existing hire gateway and createdAgentId links to it.
CREATE TABLE "JobProposal" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "proposedByAgentId" TEXT,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "departmentName" TEXT NOT NULL,
    "managerName" TEXT,
    "jobDescription" TEXT NOT NULL,
    "responsibilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "tools" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "integrations" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "autonomy" "AutonomyLevel" NOT NULL DEFAULT 'ASK',
    "model" "ClaudeModel" NOT NULL DEFAULT 'SONNET',
    "budgetTokens" INTEGER,
    "kpis" JSONB,
    "customerFacing" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAgentId" TEXT,
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobProposal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "JobProposal_companyId_status_idx" ON "JobProposal"("companyId", "status");

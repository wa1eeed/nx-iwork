-- Company Brain: structured organizational knowledge (KnowledgeItem).
-- Distinct from CompanyDNA (flat profile) and FaqItem (customer Q&A). Carries
-- scope/source/provenance/classification/verification/version/validity so
-- retrieval can enforce isolation + authority. Embedded (1536) for semantic
-- recall; pg_trgm GIN index powers keyword recall without embeddings.

-- CreateEnum
CREATE TYPE "KnowledgeScope" AS ENUM ('PLATFORM', 'TENANT', 'DEPARTMENT', 'AGENT');
CREATE TYPE "KnowledgeSource" AS ENUM ('OWNER_MANUAL', 'DOCUMENT', 'MODULE_DATA', 'AGENT_OUTPUT', 'EXTERNAL_RESEARCH', 'AGENT_INFERENCE', 'INTEGRATION');
CREATE TYPE "KnowledgeClassification" AS ENUM ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL');
CREATE TYPE "KnowledgeVerification" AS ENUM ('UNVERIFIED', 'OWNER_APPROVED', 'SYSTEM_VERIFIED', 'REJECTED');
CREATE TYPE "KnowledgeStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'SUPERSEDED', 'EXPIRED');

-- CreateTable
CREATE TABLE "KnowledgeItem" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "scope" "KnowledgeScope" NOT NULL DEFAULT 'TENANT',
    "departmentId" TEXT,
    "agentId" TEXT,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT,
    "source" "KnowledgeSource" NOT NULL DEFAULT 'OWNER_MANUAL',
    "sourceRef" TEXT,
    "provenance" JSONB,
    "classification" "KnowledgeClassification" NOT NULL DEFAULT 'INTERNAL',
    "verification" "KnowledgeVerification" NOT NULL DEFAULT 'OWNER_APPROVED',
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersededById" TEXT,
    "createdByUserId" TEXT,
    "createdByAgentId" TEXT,
    "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3),
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastAccessedAt" TIMESTAMP(3),

    CONSTRAINT "KnowledgeItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KnowledgeItem_companyId_idx" ON "KnowledgeItem"("companyId");
CREATE INDEX "KnowledgeItem_companyId_scope_idx" ON "KnowledgeItem"("companyId", "scope");
CREATE INDEX "KnowledgeItem_companyId_verification_status_idx" ON "KnowledgeItem"("companyId", "verification", "status");
CREATE INDEX "KnowledgeItem_departmentId_idx" ON "KnowledgeItem"("departmentId");
CREATE INDEX "KnowledgeItem_agentId_idx" ON "KnowledgeItem"("agentId");
CREATE INDEX "KnowledgeItem_status_idx" ON "KnowledgeItem"("status");

-- Keyword recall (works without embeddings): trigram GIN over title + content.
CREATE INDEX "KnowledgeItem_title_trgm" ON "KnowledgeItem" USING gin ("title" gin_trgm_ops);
CREATE INDEX "KnowledgeItem_content_trgm" ON "KnowledgeItem" USING gin ("content" gin_trgm_ops);

-- Semantic recall: cosine HNSW over the embedding (same op class as AgentMemory).
CREATE INDEX "KnowledgeItem_embedding_hnsw" ON "KnowledgeItem" USING hnsw ("embedding" vector_cosine_ops);

-- AddForeignKey
ALTER TABLE "KnowledgeItem" ADD CONSTRAINT "KnowledgeItem_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeItem" ADD CONSTRAINT "KnowledgeItem_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "KnowledgeItem" ADD CONSTRAINT "KnowledgeItem_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "KnowledgeItem" ADD CONSTRAINT "KnowledgeItem_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "KnowledgeItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Skills Engine (Master Vision §13): structured skills — version + ordered
-- procedures + expected output + validation rules. A skill becomes a real
-- "how to do the work" procedure, not just an injected prompt.
ALTER TABLE "Skill" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Skill" ADD COLUMN "procedures" JSONB;
ALTER TABLE "Skill" ADD COLUMN "expectedOutput" TEXT;
ALTER TABLE "Skill" ADD COLUMN "validationRules" TEXT;

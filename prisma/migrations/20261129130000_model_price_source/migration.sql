-- Add pricing provenance (source URL / note) to the pricing catalog
ALTER TABLE "ModelPrice" ADD COLUMN "source" TEXT;

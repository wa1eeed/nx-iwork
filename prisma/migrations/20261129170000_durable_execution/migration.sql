-- Durable execution: retry-with-backoff + cooperative cancellation on Task.
-- A retryable failure re-queues (PENDING + dueAt backoff) until maxAttempts, then
-- dead-letters (FAILED). cancelRequested lets an in-flight task finalize CANCELLED.
ALTER TABLE "Task" ADD COLUMN "maxAttempts" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "Task" ADD COLUMN "cancelRequested" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Task" ADD COLUMN "lastError" TEXT;

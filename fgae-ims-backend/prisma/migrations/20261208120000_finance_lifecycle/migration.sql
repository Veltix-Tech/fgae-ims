-- CreateEnum
CREATE TYPE "ProviderEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED');
CREATE TYPE "ReviewStage" AS ENUM ('FIELD_SUPERVISOR', 'FINANCE');
CREATE TYPE "ReviewAction" AS ENUM ('FORWARDED', 'REJECTED');

-- AlterEnum: AllowanceStatus (old statuses are mapped to the new lifecycle)

CREATE TYPE "AllowanceStatus_new" AS ENUM ('SUBMITTED', 'SUPERVISOR_REJECTED', 'FORWARDED_TO_FINANCE', 'FINANCE_REJECTED', 'TRANSFER_PROCESSING', 'PAID', 'TRANSFER_FAILED', 'TRANSFER_UNKNOWN');
ALTER TABLE "allowance_requests" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "allowance_requests" ALTER COLUMN "status" TYPE "AllowanceStatus_new" USING (
  CASE "status"::text
    WHEN 'DRAFT' THEN 'SUBMITTED'
    WHEN 'SUBMITTED' THEN 'SUBMITTED'
    WHEN 'VERIFIED' THEN 'FORWARDED_TO_FINANCE'
    WHEN 'APPROVED' THEN 'FORWARDED_TO_FINANCE'
    WHEN 'PROCESSING' THEN 'TRANSFER_PROCESSING'
    WHEN 'PAID' THEN 'PAID'
    WHEN 'FAILED' THEN 'TRANSFER_FAILED'
  END::"AllowanceStatus_new"
);
ALTER TYPE "AllowanceStatus" RENAME TO "AllowanceStatus_old";
ALTER TYPE "AllowanceStatus_new" RENAME TO "AllowanceStatus";
DROP TYPE "AllowanceStatus_old";
ALTER TABLE "allowance_requests" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';


-- AlterEnum
ALTER TYPE "DisbursementStatus" ADD VALUE 'UNKNOWN';
ALTER TYPE "PaymentStatus" ADD VALUE 'PROCESSING';
ALTER TYPE "PaymentStatus" ADD VALUE 'UNKNOWN';

-- DropForeignKey
ALTER TABLE "allowance_requests" DROP CONSTRAINT "allowance_requests_approvedById_fkey";
ALTER TABLE "allowance_requests" DROP CONSTRAINT "allowance_requests_budgetAllocationId_fkey";
ALTER TABLE "allowance_requests" DROP CONSTRAINT "allowance_requests_projectId_fkey";
ALTER TABLE "allowance_requests" DROP CONSTRAINT "allowance_requests_verifiedById_fkey";

-- DropIndex
DROP INDEX "allowance_requests_approvedById_idx";
DROP INDEX "allowance_requests_budgetAllocationId_idx";
DROP INDEX "allowance_requests_projectId_status_idx";
DROP INDEX "allowance_requests_verifiedById_idx";

-- CreateTable
CREATE TABLE "payment_provider_events" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "providerEventId" VARCHAR(100),
    "paymentId" UUID,
    "providerTransactionId" VARCHAR(100),
    "payload" JSONB NOT NULL,
    "signatureVerified" BOOLEAN NOT NULL DEFAULT false,
    "processingStatus" "ProviderEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "receivedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(6),

    CONSTRAINT "payment_provider_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "allowance_reviews" (
    "id" UUID NOT NULL,
    "allowanceRequestId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "stage" "ReviewStage" NOT NULL,
    "action" "ReviewAction" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "allowance_reviews_pkey" PRIMARY KEY ("id")
);

-- Keep history: copy the old verifier / approver into the review table BEFORE their columns are dropped
INSERT INTO "allowance_reviews" ("id", "allowanceRequestId", "reviewerId", "stage", "action", "createdAt")
SELECT gen_random_uuid(), "id", "verifiedById", 'FIELD_SUPERVISOR', 'FORWARDED', COALESCE("verifiedAt", "updatedAt")
FROM "allowance_requests" WHERE "verifiedById" IS NOT NULL;

INSERT INTO "allowance_reviews" ("id", "allowanceRequestId", "reviewerId", "stage", "action", "createdAt")
SELECT gen_random_uuid(), "id", "approvedById", 'FINANCE', 'FORWARDED', COALESCE("approvedAt", "updatedAt")
FROM "allowance_requests" WHERE "approvedById" IS NOT NULL;

-- reason becomes required: fill any empty one first
UPDATE "allowance_requests" SET "reason" = 'Not provided (migrated)' WHERE "reason" IS NULL OR btrim("reason") = '';

-- AlterTable
ALTER TABLE "allowance_requests" DROP COLUMN "approvedAt",
DROP COLUMN "approvedById",
DROP COLUMN "budgetAllocationId",
DROP COLUMN "projectId",
DROP COLUMN "verifiedAt",
DROP COLUMN "verifiedById",
ADD COLUMN     "endDate" DATE,
ADD COLUMN     "startDate" DATE,
ADD COLUMN     "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "reason" SET NOT NULL,
ALTER COLUMN "reason" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';

ALTER TABLE "payments" ADD COLUMN     "idempotencyKey" VARCHAR(100),
ADD COLUMN     "initiatedAt" TIMESTAMPTZ(6),
ADD COLUMN     "provider" VARCHAR(30) NOT NULL DEFAULT 'TELEBIRR',
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "payment_provider_events_providerEventId_key" ON "payment_provider_events"("providerEventId");
CREATE INDEX "payment_provider_events_paymentId_idx" ON "payment_provider_events"("paymentId");
CREATE INDEX "payment_provider_events_processingStatus_receivedAt_idx" ON "payment_provider_events"("processingStatus", "receivedAt");
CREATE INDEX "allowance_reviews_allowanceRequestId_idx" ON "allowance_reviews"("allowanceRequestId");
CREATE INDEX "allowance_reviews_reviewerId_idx" ON "allowance_reviews"("reviewerId");
CREATE INDEX "allowance_requests_status_submittedAt_idx" ON "allowance_requests"("status", "submittedAt");
CREATE UNIQUE INDEX "payments_idempotencyKey_key" ON "payments"("idempotencyKey");

-- AddForeignKey
ALTER TABLE "payment_provider_events" ADD CONSTRAINT "payment_provider_events_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "allowance_reviews" ADD CONSTRAINT "allowance_reviews_allowanceRequestId_fkey" FOREIGN KEY ("allowanceRequestId") REFERENCES "allowance_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "allowance_reviews" ADD CONSTRAINT "allowance_reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
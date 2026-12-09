ALTER TABLE "payments"
ADD COLUMN "merchantOrderId" VARCHAR(100),
ADD COLUMN "providerOrderReference" VARCHAR(150),
ADD COLUMN "checkoutUrl" TEXT,
ADD COLUMN "lastReconciledAt" TIMESTAMPTZ(6),
ADD COLUMN "reconciliationAttemptCount" INTEGER NOT NULL DEFAULT 0;

UPDATE "payments"
SET "merchantOrderId" = "paymentReference"
WHERE "merchantOrderId" IS NULL;

ALTER TABLE "payments"
ALTER COLUMN "merchantOrderId" SET NOT NULL;

CREATE UNIQUE INDEX "payments_merchantOrderId_key"
ON "payments"("merchantOrderId");

CREATE UNIQUE INDEX "payments_providerOrderReference_key"
ON "payments"("providerOrderReference");

CREATE INDEX "payments_status_expiresAt_idx"
ON "payments"("status", "expiresAt");

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "payments"
        WHERE "status" = 'PENDING'
        GROUP BY "applicationId"
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Cannot enforce one pending volunteer payment per application: duplicate PENDING attempts exist';
    END IF;
END $$;

CREATE UNIQUE INDEX "payments_one_pending_per_application_key"
ON "payments"("applicationId")
WHERE "status" = 'PENDING';

ALTER TABLE "volunteer_applications"
ALTER COLUMN "departmentId" DROP NOT NULL;

CREATE TABLE "volunteer_application_payment_tokens" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volunteer_application_payment_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "volunteer_application_payment_tokens_applicationId_key"
ON "volunteer_application_payment_tokens"("applicationId");

CREATE UNIQUE INDEX "volunteer_application_payment_tokens_tokenHash_key"
ON "volunteer_application_payment_tokens"("tokenHash");

CREATE INDEX "volunteer_application_payment_tokens_expiresAt_idx"
ON "volunteer_application_payment_tokens"("expiresAt");

ALTER TABLE "volunteer_application_payment_tokens"
ADD CONSTRAINT "volunteer_application_payment_tokens_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "volunteer_applications"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

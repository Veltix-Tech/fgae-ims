-- Volunteer project preferences are separate from actual deployments.
CREATE TYPE "VolunteerProjectRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "volunteer_applications"
  ADD COLUMN "preferredProjectId" UUID;

UPDATE "volunteer_applications" AS application
SET "departmentId" = volunteer."departmentId"
FROM "volunteers" AS volunteer
WHERE volunteer."applicationId" = application."id"
  AND application."departmentId" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "volunteer_applications" WHERE "departmentId" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot make volunteer_applications.departmentId required: unresolved NULL rows remain';
  END IF;
END $$;

ALTER TABLE "volunteer_applications"
  ALTER COLUMN "departmentId" SET NOT NULL;

CREATE TABLE "volunteer_project_requests" (
  "id" UUID NOT NULL,
  "volunteerId" UUID NOT NULL,
  "applicationId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "status" "VolunteerProjectRequestStatus" NOT NULL DEFAULT 'PENDING',
  "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMPTZ(6),
  "reviewedById" UUID,
  "rejectionReason" TEXT,
  CONSTRAINT "volunteer_project_requests_pkey" PRIMARY KEY ("id")
);

CREATE TYPE "VolunteerProjectRequestReviewAction" AS ENUM ('APPROVED', 'REJECTED');

CREATE TABLE "volunteer_project_request_reviews" (
  "id" UUID NOT NULL,
  "requestId" UUID NOT NULL,
  "reviewerId" UUID NOT NULL,
  "action" "VolunteerProjectRequestReviewAction" NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "volunteer_project_request_reviews_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "volunteer_applications_preferredProjectId_idx"
  ON "volunteer_applications"("preferredProjectId");
CREATE INDEX "volunteer_project_requests_volunteerId_status_requestedAt_idx"
  ON "volunteer_project_requests"("volunteerId", "status", "requestedAt");
CREATE INDEX "volunteer_project_requests_applicationId_status_idx"
  ON "volunteer_project_requests"("applicationId", "status");
CREATE INDEX "volunteer_project_requests_projectId_status_idx"
  ON "volunteer_project_requests"("projectId", "status");
CREATE INDEX "volunteer_project_requests_reviewedById_idx"
  ON "volunteer_project_requests"("reviewedById");
CREATE INDEX "volunteer_project_request_reviews_requestId_createdAt_idx"
  ON "volunteer_project_request_reviews"("requestId", "createdAt");
CREATE INDEX "volunteer_project_request_reviews_reviewerId_idx"
  ON "volunteer_project_request_reviews"("reviewerId");

ALTER TABLE "volunteer_applications"
  ADD CONSTRAINT "volunteer_applications_preferredProjectId_fkey"
  FOREIGN KEY ("preferredProjectId") REFERENCES "projects"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "volunteer_project_requests"
  ADD CONSTRAINT "volunteer_project_requests_volunteerId_fkey"
  FOREIGN KEY ("volunteerId") REFERENCES "volunteers"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "volunteer_project_requests_applicationId_fkey"
  FOREIGN KEY ("applicationId") REFERENCES "volunteer_applications"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "volunteer_project_requests_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "projects"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "volunteer_project_requests_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "volunteer_project_request_reviews"
  ADD CONSTRAINT "volunteer_project_request_reviews_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "volunteer_project_requests"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "volunteer_project_request_reviews_reviewerId_fkey"
  FOREIGN KEY ("reviewerId") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

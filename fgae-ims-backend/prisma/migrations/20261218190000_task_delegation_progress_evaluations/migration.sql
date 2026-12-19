CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');
CREATE TYPE "TaskSupervisorAssignmentStatus" AS ENUM ('ACTIVE', 'REASSIGNED', 'CANCELLED');
CREATE TYPE "TaskProgressSubmissionStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REVISION_REQUESTED');
CREATE TYPE "TaskProgressDecision" AS ENUM ('APPROVED', 'REVISION_REQUESTED');
CREATE TYPE "PerformanceEvaluationStatus" AS ENUM ('PENDING_CONFIRMATION', 'CONFIRMED', 'RETURNED_FOR_REVISION');
CREATE TYPE "PerformanceEvaluationDecision" AS ENUM ('CONFIRMED', 'RETURNED_FOR_REVISION');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "tasks") THEN
    RAISE EXCEPTION 'Existing tasks require an approved Department mapping before this migration can make tasks department-scoped';
  END IF;
END $$;

ALTER TABLE "tasks"
  ADD COLUMN "departmentId" UUID NOT NULL,
  ADD COLUMN "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "startDate" DATE,
  ADD COLUMN "expectedDeliverables" TEXT;

ALTER TABLE "tasks"
  ADD CONSTRAINT "tasks_departmentId_fkey"
  FOREIGN KEY ("departmentId") REFERENCES "departments"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "task_assignments"
  DROP CONSTRAINT "task_assignments_taskId_fkey";

ALTER TABLE "task_assignments"
  ADD CONSTRAINT "task_assignments_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "tasks"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "tasks_departmentId_idx" ON "tasks"("departmentId");

CREATE TABLE "task_supervisor_assignments" (
  "id" UUID NOT NULL,
  "taskId" UUID NOT NULL,
  "supervisorId" UUID NOT NULL,
  "assignedById" UUID NOT NULL,
  "status" "TaskSupervisorAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "notes" TEXT,
  "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "task_supervisor_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "task_supervisor_assignments_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_supervisor_assignments_supervisorId_fkey"
    FOREIGN KEY ("supervisorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_supervisor_assignments_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_supervisor_assignments_endedAt_check"
    CHECK (("status" = 'ACTIVE' AND "endedAt" IS NULL) OR ("status" <> 'ACTIVE' AND "endedAt" IS NOT NULL))
);

CREATE UNIQUE INDEX "task_supervisor_assignments_one_active_idx"
  ON "task_supervisor_assignments"("taskId") WHERE "status" = 'ACTIVE';
CREATE INDEX "task_supervisor_assignments_taskId_status_idx"
  ON "task_supervisor_assignments"("taskId", "status");
CREATE INDEX "task_supervisor_assignments_supervisorId_status_idx"
  ON "task_supervisor_assignments"("supervisorId", "status");
CREATE INDEX "task_supervisor_assignments_assignedById_idx"
  ON "task_supervisor_assignments"("assignedById");

CREATE TABLE "task_progress_submissions" (
  "id" UUID NOT NULL,
  "taskAssignmentId" UUID NOT NULL,
  "submittedById" UUID NOT NULL,
  "progressPercent" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "workCompleted" TEXT,
  "challenges" TEXT,
  "status" "TaskProgressSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
  "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "task_progress_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "task_progress_submissions_taskAssignmentId_fkey"
    FOREIGN KEY ("taskAssignmentId") REFERENCES "task_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_progress_submissions_submittedById_fkey"
    FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_progress_submissions_progressPercent_check"
    CHECK ("progressPercent" BETWEEN 0 AND 100)
);
CREATE INDEX "task_progress_submissions_taskAssignmentId_submittedAt_idx"
  ON "task_progress_submissions"("taskAssignmentId", "submittedAt");
CREATE INDEX "task_progress_submissions_submittedById_submittedAt_idx"
  ON "task_progress_submissions"("submittedById", "submittedAt");
CREATE INDEX "task_progress_submissions_status_submittedAt_idx"
  ON "task_progress_submissions"("status", "submittedAt");

CREATE TABLE "task_progress_reviews" (
  "id" UUID NOT NULL,
  "submissionId" UUID NOT NULL,
  "reviewerId" UUID NOT NULL,
  "decision" "TaskProgressDecision" NOT NULL,
  "notes" TEXT,
  "reviewedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "task_progress_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "task_progress_reviews_submissionId_fkey"
    FOREIGN KEY ("submissionId") REFERENCES "task_progress_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_progress_reviews_reviewerId_fkey"
    FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_progress_reviews_revision_reason_check"
    CHECK ("decision" <> 'REVISION_REQUESTED' OR ("notes" IS NOT NULL AND btrim("notes") <> ''))
);
CREATE INDEX "task_progress_reviews_submissionId_reviewedAt_idx"
  ON "task_progress_reviews"("submissionId", "reviewedAt");
CREATE INDEX "task_progress_reviews_reviewerId_reviewedAt_idx"
  ON "task_progress_reviews"("reviewerId", "reviewedAt");

CREATE TABLE "task_progress_evidence" (
  "id" UUID NOT NULL,
  "submissionId" UUID NOT NULL,
  "storageKey" VARCHAR(255) NOT NULL,
  "originalName" VARCHAR(255) NOT NULL,
  "mediaType" VARCHAR(100) NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "uploadedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "task_progress_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "task_progress_evidence_submissionId_fkey"
    FOREIGN KEY ("submissionId") REFERENCES "task_progress_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "task_progress_evidence_storageKey_key" UNIQUE ("storageKey"),
  CONSTRAINT "task_progress_evidence_size_check"
    CHECK ("byteSize" BETWEEN 1 AND 10485760)
);
CREATE INDEX "task_progress_evidence_submissionId_uploadedAt_idx"
  ON "task_progress_evidence"("submissionId", "uploadedAt");

CREATE TABLE "performance_evaluations" (
  "id" UUID NOT NULL,
  "taskAssignmentId" UUID NOT NULL,
  "status" "PerformanceEvaluationStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  "currentVersion" INTEGER NOT NULL DEFAULT 1,
  "confirmedById" UUID,
  "confirmedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "performance_evaluations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "performance_evaluations_taskAssignmentId_fkey"
    FOREIGN KEY ("taskAssignmentId") REFERENCES "task_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluations_confirmedById_fkey"
    FOREIGN KEY ("confirmedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluations_taskAssignmentId_key" UNIQUE ("taskAssignmentId"),
  CONSTRAINT "performance_evaluations_currentVersion_check" CHECK ("currentVersion" >= 1),
  CONSTRAINT "performance_evaluations_confirmation_state_check"
    CHECK (("status" = 'CONFIRMED' AND "confirmedById" IS NOT NULL AND "confirmedAt" IS NOT NULL)
      OR ("status" <> 'CONFIRMED' AND "confirmedById" IS NULL AND "confirmedAt" IS NULL))
);
CREATE INDEX "performance_evaluations_status_createdAt_idx"
  ON "performance_evaluations"("status", "createdAt");
CREATE INDEX "performance_evaluations_confirmedById_confirmedAt_idx"
  ON "performance_evaluations"("confirmedById", "confirmedAt");

CREATE TABLE "performance_evaluation_versions" (
  "id" UUID NOT NULL,
  "evaluationId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "overallRating" INTEGER NOT NULL,
  "feedback" TEXT NOT NULL,
  "strengths" TEXT,
  "areasForImprovement" TEXT,
  "evaluationDate" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" UUID NOT NULL,
  "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "performance_evaluation_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "performance_evaluation_versions_evaluationId_fkey"
    FOREIGN KEY ("evaluationId") REFERENCES "performance_evaluations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluation_versions_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluation_versions_evaluationId_version_key" UNIQUE ("evaluationId", "version"),
  CONSTRAINT "performance_evaluation_versions_rating_check" CHECK ("overallRating" BETWEEN 1 AND 10),
  CONSTRAINT "performance_evaluation_versions_version_check" CHECK ("version" >= 1)
);
CREATE INDEX "performance_evaluation_versions_createdById_submittedAt_idx"
  ON "performance_evaluation_versions"("createdById", "submittedAt");

CREATE TABLE "performance_evaluation_reviews" (
  "id" UUID NOT NULL,
  "evaluationId" UUID NOT NULL,
  "versionId" UUID NOT NULL,
  "reviewerId" UUID NOT NULL,
  "decision" "PerformanceEvaluationDecision" NOT NULL,
  "notes" TEXT,
  "reviewedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "performance_evaluation_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "performance_evaluation_reviews_evaluationId_fkey"
    FOREIGN KEY ("evaluationId") REFERENCES "performance_evaluations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluation_reviews_versionId_fkey"
    FOREIGN KEY ("versionId") REFERENCES "performance_evaluation_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluation_reviews_reviewerId_fkey"
    FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "performance_evaluation_reviews_return_reason_check"
    CHECK ("decision" <> 'RETURNED_FOR_REVISION' OR ("notes" IS NOT NULL AND btrim("notes") <> ''))
);
CREATE INDEX "performance_evaluation_reviews_evaluationId_reviewedAt_idx"
  ON "performance_evaluation_reviews"("evaluationId", "reviewedAt");
CREATE INDEX "performance_evaluation_reviews_versionId_idx"
  ON "performance_evaluation_reviews"("versionId");
CREATE INDEX "performance_evaluation_reviews_reviewerId_reviewedAt_idx"
  ON "performance_evaluation_reviews"("reviewerId", "reviewedAt");

INSERT INTO "permissions" ("id", "key", "module", "label", "description", "createdAt")
VALUES
  (gen_random_uuid(), 'task:assign_supervisor', 'Tasks', 'Assign tasks to supervisors', 'Assign project tasks to eligible Field Supervisors.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:progress_submit', 'Tasks', 'Submit task progress', 'Submit progress and evidence for own task assignments.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:progress_review', 'Tasks', 'Review task progress', 'Approve task progress or request revisions within scope.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:evaluation_create', 'Tasks', 'Prepare volunteer evaluations', 'Submit volunteer task evaluations for confirmation.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:evaluation_confirm', 'Tasks', 'Confirm volunteer evaluations', 'Confirm or return evaluations within authorized scope.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:evaluation_read', 'Tasks', 'View volunteer evaluations', 'View evaluations within assigned organizational scope.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:evaluation_own_read', 'Tasks', 'View own confirmed evaluations', 'View only the volunteer''s own confirmed evaluations.', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'task:performance_report', 'Tasks', 'View performance reports', 'View scoped summaries of confirmed volunteer evaluations.', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET
  "module" = EXCLUDED."module",
  "label" = EXCLUDED."label",
  "description" = EXCLUDED."description";

INSERT INTO "role_permissions" ("id", "roleId", "permissionId", "createdAt")
SELECT gen_random_uuid(), r."id", p."id", CURRENT_TIMESTAMP
FROM "roles" r
JOIN "permissions" p ON p."key" IN (
  'task:assign_supervisor',
  'task:progress_submit',
  'task:progress_review',
  'task:evaluation_create',
  'task:evaluation_confirm',
  'task:evaluation_read',
  'task:evaluation_own_read',
  'task:performance_report'
)
WHERE
  r."code" = 'SUPER_ADMIN'
  OR (r."code" = 'AREA_MANAGER' AND p."key" IN (
    'task:evaluation_confirm',
    'task:evaluation_read',
    'task:performance_report'
  ))
  OR (r."code" = 'PROJECT_MANAGER' AND p."key" IN (
    'task:assign_supervisor',
    'task:evaluation_confirm',
    'task:evaluation_read',
    'task:performance_report'
  ))
  OR (r."code" = 'FIELD_SUPERVISOR' AND p."key" IN (
    'task:progress_review',
    'task:evaluation_create',
    'task:evaluation_read'
  ))
  OR (r."code" = 'VOLUNTEER' AND p."key" IN (
    'task:progress_submit',
    'task:evaluation_own_read'
  ))
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

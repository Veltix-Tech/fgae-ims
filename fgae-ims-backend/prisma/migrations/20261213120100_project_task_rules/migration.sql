-- RLS on the new tables (same as the rest of the database)
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_assignments" ENABLE ROW LEVEL SECURITY;

-- A rejected project must have a reason (PDF section 8)
ALTER TABLE "projects" ADD CONSTRAINT "projects_rejection_reason_required"
  CHECK ("status" <> 'REJECTED' OR ("rejectionReason" IS NOT NULL AND btrim("rejectionReason") <> ''));
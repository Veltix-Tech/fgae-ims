-- Stage the allowance-to-assignment link safely.
-- Existing allowance rows are preserved and remain NULL until an assignment
-- can be verified unambiguously. New volunteer submissions must provide it.
ALTER TABLE "allowance_requests"
  ADD COLUMN "volunteerAssignmentId" UUID;

CREATE INDEX "allowance_requests_volunteerAssignmentId_idx"
  ON "allowance_requests"("volunteerAssignmentId");

ALTER TABLE "allowance_requests"
  ADD CONSTRAINT "allowance_requests_volunteerAssignmentId_fkey"
  FOREIGN KEY ("volunteerAssignmentId") REFERENCES "volunteer_assignments"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

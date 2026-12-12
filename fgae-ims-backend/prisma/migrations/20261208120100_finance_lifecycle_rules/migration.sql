-- RLS on the new tables (same as the rest of the database)
ALTER TABLE "allowance_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment_provider_events" ENABLE ROW LEVEL SECURITY;

-- A rejection must have a reason
ALTER TABLE "allowance_reviews" ADD CONSTRAINT "allowance_reviews_reason_required"
  CHECK ("action" <> 'REJECTED' OR ("reason" IS NOT NULL AND btrim("reason") <> ''));

-- One request can never have two active/successful payouts
CREATE UNIQUE INDEX "allowance_disbursements_one_active_per_request"
  ON "allowance_disbursements" ("allowanceRequestId")
  WHERE "status" IN ('PROCESSING', 'PAID', 'UNKNOWN');

-- Review history cannot be edited or deleted
CREATE OR REPLACE FUNCTION fgae_block_review_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'allowance_reviews is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER allowance_reviews_append_only
  BEFORE UPDATE OR DELETE ON "allowance_reviews"
  FOR EACH ROW EXECUTE FUNCTION fgae_block_review_changes();

-- Only allowed status moves on allowance requests
CREATE OR REPLACE FUNCTION fgae_check_allowance_status() RETURNS trigger AS $$
BEGIN
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    IF NOT (
      (OLD."status" = 'SUBMITTED'            AND NEW."status" IN ('SUPERVISOR_REJECTED', 'FORWARDED_TO_FINANCE')) OR
      (OLD."status" = 'FORWARDED_TO_FINANCE' AND NEW."status" IN ('FINANCE_REJECTED', 'TRANSFER_PROCESSING')) OR
      (OLD."status" = 'TRANSFER_PROCESSING'  AND NEW."status" IN ('PAID', 'TRANSFER_FAILED', 'TRANSFER_UNKNOWN')) OR
      (OLD."status" = 'TRANSFER_UNKNOWN'     AND NEW."status" IN ('PAID', 'TRANSFER_FAILED'))
    ) THEN
      RAISE EXCEPTION 'Invalid allowance status change: % -> %', OLD."status", NEW."status";
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER allowance_requests_status_flow
  BEFORE UPDATE OF "status" ON "allowance_requests"
  FOR EACH ROW EXECUTE FUNCTION fgae_check_allowance_status();
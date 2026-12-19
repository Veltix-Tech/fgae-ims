-- Allowed status moves, now with the Finance approval step.
-- FORWARDED_TO_FINANCE -> TRANSFER_PROCESSING stays allowed for now, because the
-- current finance service still starts the transfer straight from FORWARDED_TO_FINANCE.
-- Remove that move once the service goes through FINANCE_APPROVED.
CREATE OR REPLACE FUNCTION fgae_check_allowance_status() RETURNS trigger AS $$
BEGIN
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    IF NOT (
      (OLD."status" = 'SUBMITTED'            AND NEW."status" IN ('SUPERVISOR_REJECTED', 'FORWARDED_TO_FINANCE')) OR
      (OLD."status" = 'FORWARDED_TO_FINANCE' AND NEW."status" IN ('FINANCE_REJECTED', 'FINANCE_APPROVED', 'TRANSFER_PROCESSING')) OR
      (OLD."status" = 'FINANCE_APPROVED'     AND NEW."status" IN ('TRANSFER_PROCESSING')) OR
      (OLD."status" = 'TRANSFER_PROCESSING'  AND NEW."status" IN ('PAID', 'TRANSFER_FAILED', 'TRANSFER_UNKNOWN')) OR
      (OLD."status" = 'TRANSFER_UNKNOWN'     AND NEW."status" IN ('PAID', 'TRANSFER_FAILED'))
    ) THEN
      RAISE EXCEPTION 'Invalid allowance status change: % -> %', OLD."status", NEW."status";
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

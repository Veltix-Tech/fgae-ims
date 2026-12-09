-- Remove time-based attendance fields while preserving all attendance records.
ALTER TABLE "volunteer_attendance"
  DROP CONSTRAINT IF EXISTS "volunteer_attendance_times_valid";

ALTER TABLE "volunteer_attendance"
  DROP COLUMN IF EXISTS "checkIn",
  DROP COLUMN IF EXISTS "checkOut";

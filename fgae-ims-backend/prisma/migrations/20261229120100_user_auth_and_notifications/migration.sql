-- ===== Users =====
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "departmentId" UUID;
CREATE INDEX IF NOT EXISTS "users_departmentId_idx" ON "users"("departmentId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_departmentId_fkey') THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_departmentId_fkey"
      FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Username: nullable for now, filled from the email, unique and always lowercase
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" VARCHAR(50);

WITH base AS (
  SELECT id,
         COALESCE(NULLIF(lower(regexp_replace(split_part(email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g')), ''), 'user') AS b,
         row_number() OVER (
           PARTITION BY lower(regexp_replace(split_part(email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
           ORDER BY "createdAt", id
         ) AS rn
  FROM "users"
)
UPDATE "users" u
SET "username" = CASE WHEN base.rn = 1 THEN base.b ELSE base.b || base.rn::text END
FROM base
WHERE base.id = u.id AND u."username" IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_username_normalized') THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_username_normalized"
      CHECK ("username" IS NULL OR "username" = lower(btrim("username")));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_key" ON "users"("username");

-- ===== Notifications =====
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "recipientUserId" UUID;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMPTZ(6);
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMPTZ(6);
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "applicationId" UUID;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "projectRequestId" UUID;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "resolvedAssignmentId" UUID;
ALTER TABLE "notifications" ALTER COLUMN "personId" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_recipient_present') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_present"
      CHECK ("personId" IS NOT NULL OR "recipientUserId" IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_applicationId_fkey') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_applicationId_fkey"
      FOREIGN KEY ("applicationId") REFERENCES "volunteer_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_projectRequestId_fkey') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_projectRequestId_fkey"
      FOREIGN KEY ("projectRequestId") REFERENCES "volunteer_project_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_recipientUserId_fkey') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipientUserId_fkey"
      FOREIGN KEY ("recipientUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_resolvedAssignmentId_fkey') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_resolvedAssignmentId_fkey"
      FOREIGN KEY ("resolvedAssignmentId") REFERENCES "volunteer_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "notifications_applicationId_idx" ON "notifications"("applicationId");
CREATE INDEX IF NOT EXISTS "notifications_projectRequestId_idx" ON "notifications"("projectRequestId");
CREATE INDEX IF NOT EXISTS "notifications_personId_resolvedAt_createdAt_idx" ON "notifications"("personId", "resolvedAt", "createdAt");
CREATE INDEX IF NOT EXISTS "notifications_recipientUserId_resolvedAt_createdAt_idx" ON "notifications"("recipientUserId", "resolvedAt", "createdAt");
CREATE INDEX IF NOT EXISTS "notifications_resolvedAssignmentId_idx" ON "notifications"("resolvedAssignmentId");
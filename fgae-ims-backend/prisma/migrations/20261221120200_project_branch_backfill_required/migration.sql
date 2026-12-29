-- Backfill (agreed with the leader): Adama Mobile Clinics 2026 has deployments only at Adama, the only branch in its area
UPDATE "projects" SET "branchId" = '5eed0003-0000-4000-8000-000000000003'
  WHERE id = '5eed0007-0000-4000-8000-000000000002' AND "branchId" IS NULL;

-- Youth Outreach 2026: Bole, confirmed by the leader
UPDATE "projects" SET "branchId" = '5eed0003-0000-4000-8000-000000000001'
  WHERE id = '5eed0007-0000-4000-8000-000000000001' AND "branchId" IS NULL;

-- Every project's branch must belong to the project's area
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "projects" p JOIN "branches" b ON b.id = p."branchId"
    WHERE b."areaId" <> p."areaId"
  ) THEN
    RAISE EXCEPTION 'A project branch is outside the project area';
  END IF;
END $$;

-- Required from now on (fails and rolls back if any project still has no branch)
ALTER TABLE "projects" ALTER COLUMN "branchId" SET NOT NULL;
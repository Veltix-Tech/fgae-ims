-- Every project will belong to one branch. Added as nullable first; backfilled and made required in later migrations.
ALTER TABLE "projects" ADD COLUMN "branchId" UUID;

CREATE INDEX "projects_branchId_idx" ON "projects"("branchId");

ALTER TABLE "projects" ADD CONSTRAINT "projects_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- The database drifted back to nullable after the project-branch deploy.
-- Re-assert the requirement (fails and rolls back if any project has no branch).
ALTER TABLE "projects" ALTER COLUMN "branchId" SET NOT NULL;
-- CreateEnum
CREATE TYPE "TaskAssignmentStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED');

-- AlterEnum
ALTER TYPE "ProjectStatus" ADD VALUE 'SUBMITTED';
ALTER TYPE "ProjectStatus" ADD VALUE 'APPROVED';
ALTER TYPE "ProjectStatus" ADD VALUE 'REJECTED';

-- DropForeignKey
ALTER TABLE "project_budget_allocations" DROP CONSTRAINT "project_budget_allocations_approvedById_fkey";
ALTER TABLE "project_budget_allocations" DROP CONSTRAINT "project_budget_allocations_projectId_fkey";

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMPTZ(6),
ADD COLUMN     "reviewedById" UUID,
ADD COLUMN     "submittedAt" TIMESTAMPTZ(6);

-- DropTable (a copy of the 3 rows is in backup_20261208.project_budget_allocations)
DROP TABLE "project_budget_allocations";

-- DropEnum
DROP TYPE "BudgetAllocationStatus";

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "dueDate" DATE,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "task_assignments" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "volunteerAssignmentId" UUID NOT NULL,
    "assignedById" UUID NOT NULL,
    "status" "TaskAssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "task_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tasks_projectId_idx" ON "tasks"("projectId");
CREATE INDEX "task_assignments_volunteerAssignmentId_status_idx" ON "task_assignments"("volunteerAssignmentId", "status");
CREATE INDEX "task_assignments_assignedById_idx" ON "task_assignments"("assignedById");
CREATE UNIQUE INDEX "task_assignments_taskId_volunteerAssignmentId_key" ON "task_assignments"("taskId", "volunteerAssignmentId");
CREATE INDEX "projects_reviewedById_idx" ON "projects"("reviewedById");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_volunteerAssignmentId_fkey" FOREIGN KEY ("volunteerAssignmentId") REFERENCES "volunteer_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
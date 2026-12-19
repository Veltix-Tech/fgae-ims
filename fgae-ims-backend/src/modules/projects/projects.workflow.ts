export const PROJECT_STATUSES = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  ACTIVE: "ACTIVE",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;

export type ProjectStatus =
  (typeof PROJECT_STATUSES)[keyof typeof PROJECT_STATUSES];

export type ProjectDecision = "APPROVE" | "REJECT";

export const canSubmitProject = (status: ProjectStatus): boolean => {
  return (
    status === PROJECT_STATUSES.DRAFT || status === PROJECT_STATUSES.REJECTED
  );
};

export const canReviewProject = (status: ProjectStatus): boolean => {
  return status === PROJECT_STATUSES.SUBMITTED;
};

export const getReviewedProjectStatus = (
  decision: ProjectDecision,
): ProjectStatus => {
  return decision === "APPROVE"
    ? PROJECT_STATUSES.APPROVED
    : PROJECT_STATUSES.REJECTED;
};

export const canActivateProject = (status: ProjectStatus): boolean => {
  return status === PROJECT_STATUSES.APPROVED;
};

export const canEditProject = (status: ProjectStatus): boolean => {
  return (
    status === PROJECT_STATUSES.DRAFT || status === PROJECT_STATUSES.REJECTED
  );
};

export const canManageProjectTasks = (status: ProjectStatus): boolean => {
  return canEditProject(status);
};

// Approved projects are ready for volunteer deployment.
export const canDeployVolunteers = (status: ProjectStatus): boolean => {
  return status === "APPROVED" || status === "ACTIVE";
};

// The first successful deployment activates the project.
export const getProjectStatusAfterDeployment = (
  status: ProjectStatus,
): ProjectStatus => {
  return status === "APPROVED" ? "ACTIVE" : status;
};

export const canChangeTaskDepartment = (
  currentDepartmentId: string,
  nextDepartmentId: string,
  assignmentCount: number,
): boolean =>
  assignmentCount === 0 || currentDepartmentId === nextDepartmentId;

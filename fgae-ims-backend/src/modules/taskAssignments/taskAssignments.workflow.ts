export const TASK_ASSIGNMENT_STATUSES = {
  PENDING: "PENDING",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
} as const;

export type TaskAssignmentStatus =
  (typeof TASK_ASSIGNMENT_STATUSES)[keyof typeof TASK_ASSIGNMENT_STATUSES];

export const canAssignTask = (
  projectStatus: string,
  volunteerAssignmentStatus: string,
): boolean => {
  return projectStatus === "ACTIVE" && volunteerAssignmentStatus === "ACTIVE";
};

export const canUpdateTaskStatus = (
  currentStatus: TaskAssignmentStatus,
  nextStatus: TaskAssignmentStatus,
): boolean => {
  if (currentStatus === TASK_ASSIGNMENT_STATUSES.COMPLETED) {
    return false;
  }

  if (nextStatus === TASK_ASSIGNMENT_STATUSES.PENDING) {
    return false;
  }

  return (
    nextStatus === TASK_ASSIGNMENT_STATUSES.IN_PROGRESS ||
    nextStatus === TASK_ASSIGNMENT_STATUSES.COMPLETED
  );
};

export const canVolunteerUpdateTask = (
  actorId: string,
  volunteerId: string,
  currentStatus: TaskAssignmentStatus,
  nextStatus: TaskAssignmentStatus,
): boolean => {
  return (
    actorId === volunteerId && canUpdateTaskStatus(currentStatus, nextStatus)
  );
};

export const canSupervisorAssignTask = (
  supervisorAreaIds: string[],
  supervisorBranchIds: string[],
  assignmentAreaId: string,
  assignmentBranchId: string,
): boolean => {
  return (
    supervisorAreaIds.includes(assignmentAreaId) ||
    supervisorBranchIds.includes(assignmentBranchId)
  );
};

export const isTaskAssignmentDuplicate = (
  existingTaskIds: string[],
  taskId: string,
): boolean => {
  return existingTaskIds.includes(taskId);
};

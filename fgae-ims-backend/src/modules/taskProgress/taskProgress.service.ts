import { Prisma } from "@prisma/client";
import type { Request } from "express";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { createAuditLog } from "../../utils/audit.js";
import {
  readTaskEvidence,
  removeTaskEvidence,
  storeTaskEvidence,
} from "../../utils/taskEvidenceStorage.js";
import { hasPermission, hasScopeAccess } from "../auth/accessPolicy.js";
import { loadAccessContext } from "../auth/accessService.js";
import { PERMISSIONS } from "../auth/permissions.js";
import type {
  CreateTaskProgressInput,
  ReviewTaskProgressInput,
} from "./taskProgress.schema.js";

const taskAssignmentInclude = {
  task: {
    select: {
      id: true,
      title: true,
      departmentId: true,
      projectId: true,
      project: { select: { id: true, name: true, status: true, areaId: true } },
      department: { select: { id: true, code: true, name: true } },
      supervisorAssignments: {
        where: { status: "ACTIVE" },
        select: { supervisorId: true },
      },
    },
  },
  volunteerAssignment: {
    select: {
      id: true,
      volunteerId: true,
      supervisorId: true,
      status: true,
      branchId: true,
      branch: { select: { areaId: true } },
      volunteer: {
        select: {
          departmentId: true,
          person: { select: { user: { select: { id: true, status: true } } } },
        },
      },
    },
  },
} satisfies Prisma.TaskAssignmentInclude;

const getContext = async (actorId: string) => {
  const context = await loadAccessContext(actorId);
  if (!context) throw new AppError("Active user access required", 403);
  return context;
};

const getAssignment = async (assignmentId: string) => {
  const assignment = await prisma.taskAssignment.findUnique({
    where: { id: assignmentId },
    include: taskAssignmentInclude,
  });
  if (!assignment) throw new AppError("Task assignment not found", 404);
  return assignment;
};

const assertVolunteerOwnsAssignment = async (
  actorId: string,
  assignmentId: string,
) => {
  const context = await getContext(actorId);
  if (
    context.role !== "VOLUNTEER" ||
    !hasPermission(context, PERMISSIONS.TASK_PROGRESS_SUBMIT)
  ) {
    throw new AppError("You cannot submit task progress", 403);
  }
  const assignment = await getAssignment(assignmentId);
  const volunteerUser = assignment.volunteerAssignment.volunteer.person.user;
  if (volunteerUser?.id !== actorId || volunteerUser.status !== "ACTIVE") {
    throw new AppError("Task assignment not found", 404);
  }
  const latestSubmission = await prisma.taskProgressSubmission.findFirst({
    where: { taskAssignmentId: assignmentId },
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
    select: { status: true },
  });
  if (
    assignment.volunteerAssignment.status !== "ACTIVE" ||
    (assignment.status === "COMPLETED" &&
      latestSubmission?.status !== "REVISION_REQUESTED") ||
    assignment.task.departmentId !==
      assignment.volunteerAssignment.volunteer.departmentId
  ) {
    throw new AppError(
      "Progress can only be submitted for an active, eligible task assignment",
      409,
    );
  }
  return assignment;
};

const assertCanReadAssignment = async (actorId: string, assignmentId: string) => {
  const context = await getContext(actorId);
  const assignment = await getAssignment(assignmentId);
  const volunteerUser = assignment.volunteerAssignment.volunteer.person.user;

  if (context.role === "VOLUNTEER") {
    if (volunteerUser?.id !== actorId) {
      throw new AppError("Task assignment not found", 404);
    }
    return assignment;
  }
  if (context.role === "FIELD_SUPERVISOR") {
    if (
      !hasPermission(context, PERMISSIONS.TASK_READ) ||
      assignment.task.supervisorAssignments[0]?.supervisorId !== actorId ||
      !hasScopeAccess(
        context,
        "BRANCH",
        assignment.volunteerAssignment.branchId,
        assignment.volunteerAssignment.branch.areaId,
      )
    ) {
      throw new AppError("Task assignment not found", 404);
    }
    return assignment;
  }
  if (
    !hasPermission(context, PERMISSIONS.TASK_READ) ||
    !hasScopeAccess(context, "AREA", assignment.task.project.areaId)
  ) {
    throw new AppError("Task assignment not found", 404);
  }
  return assignment;
};

export const submitTaskProgress = async (
  actorId: string,
  assignmentId: string,
  input: CreateTaskProgressInput,
  request?: Request,
) => {
  const assignment = await assertVolunteerOwnsAssignment(actorId, assignmentId);
  return prisma.$transaction(async (tx) => {
    const submission = await tx.taskProgressSubmission.create({
      data: {
        taskAssignmentId: assignment.id,
        submittedById: actorId,
        progressPercent: input.progressPercent,
        description: input.description,
        workCompleted: input.workCompleted ?? null,
        challenges: input.challenges ?? null,
      },
      include: {
        reviews: true,
        evidence: {
          select: {
            id: true,
            originalName: true,
            mediaType: true,
            byteSize: true,
            sha256: true,
            uploadedAt: true,
          },
        },
      },
    });
    if (assignment.status === "PENDING" || assignment.status === "COMPLETED") {
      await tx.taskAssignment.update({
        where: { id: assignment.id },
        data: { status: "IN_PROGRESS", completedAt: null },
      });
    }
    await createAuditLog(tx, {
      actorId,
      action: "CREATE",
      entity: "TASK_PROGRESS_SUBMISSION",
      entityId: submission.id,
      ...(request ? { request } : {}),
      scope: {
        areaId: assignment.task.project.areaId,
        branchId: assignment.volunteerAssignment.branchId,
      },
      newValues: {
        taskAssignmentId: assignment.id,
        progressPercent: input.progressPercent,
        status: submission.status,
      },
    });
    return submission;
  });
};

export const listTaskProgress = async (
  actorId: string,
  assignmentId: string,
) => {
  await assertCanReadAssignment(actorId, assignmentId);
  return prisma.taskProgressSubmission.findMany({
    where: { taskAssignmentId: assignmentId },
    include: {
      submittedBy: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
      reviews: {
        include: {
          reviewer: {
            select: { id: true, firstName: true, middleName: true, lastName: true },
          },
        },
        orderBy: { reviewedAt: "asc" },
      },
      evidence: {
        select: {
          id: true,
          originalName: true,
          mediaType: true,
          byteSize: true,
          sha256: true,
          uploadedAt: true,
        },
        orderBy: { uploadedAt: "asc" },
      },
    },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
  });
};

const assertSupervisorCanReview = async (
  actorId: string,
  submissionId: string,
) => {
  const context = await getContext(actorId);
  if (
    context.role !== "FIELD_SUPERVISOR" ||
    !hasPermission(context, PERMISSIONS.TASK_PROGRESS_REVIEW)
  ) {
    throw new AppError("You cannot review task progress", 403);
  }
  const submission = await prisma.taskProgressSubmission.findUnique({
    where: { id: submissionId },
    include: {
      taskAssignment: { include: taskAssignmentInclude },
    },
  });
  if (!submission) throw new AppError("Progress submission not found", 404);
  const assignment = submission.taskAssignment;
  if (
    assignment.task.supervisorAssignments[0]?.supervisorId !== actorId ||
    !hasScopeAccess(
      context,
      "BRANCH",
      assignment.volunteerAssignment.branchId,
      assignment.volunteerAssignment.branch.areaId,
    )
  ) {
    throw new AppError("Progress submission not found", 404);
  }
  return { context, submission, assignment };
};

export const reviewTaskProgress = async (
  actorId: string,
  submissionId: string,
  input: ReviewTaskProgressInput,
  request?: Request,
) => {
  const { submission, assignment } = await assertSupervisorCanReview(
    actorId,
    submissionId,
  );
  if (submission.status !== "SUBMITTED") {
    throw new AppError("This progress submission has already been reviewed", 409);
  }

  return prisma.$transaction(async (tx) => {
    const status = input.decision;
    const updated = await tx.taskProgressSubmission.update({
      where: { id: submissionId, status: "SUBMITTED" },
      data: { status },
      include: { reviews: true },
    });
    const review = await tx.taskProgressReview.create({
      data: {
        submissionId,
        reviewerId: actorId,
        decision: input.decision,
        notes: input.notes ?? null,
      },
    });
    if (
      input.decision === "REVISION_REQUESTED" &&
      assignment.status === "COMPLETED"
    ) {
      await tx.taskAssignment.update({
        where: { id: assignment.id },
        data: { status: "IN_PROGRESS", completedAt: null },
      });
    }
    await createAuditLog(tx, {
      actorId,
      action: input.decision === "APPROVED" ? "APPROVE" : "REJECT",
      entity: "TASK_PROGRESS_SUBMISSION",
      entityId: submissionId,
      ...(request ? { request } : {}),
      scope: {
        areaId: assignment.task.project.areaId,
        branchId: assignment.volunteerAssignment.branchId,
      },
      oldValues: { status: submission.status },
      newValues: { status, reviewId: review.id, notes: input.notes ?? null },
    });
    return { submission: updated, review };
  });
};

const assertCanReadSubmission = async (
  actorId: string,
  submissionId: string,
) => {
  const submission = await prisma.taskProgressSubmission.findUnique({
    where: { id: submissionId },
    select: { id: true, taskAssignmentId: true },
  });
  if (!submission) throw new AppError("Evidence not found", 404);
  await assertCanReadAssignment(actorId, submission.taskAssignmentId);
  return submission;
};

export const uploadTaskEvidence = async (
  actorId: string,
  submissionId: string,
  data: Buffer,
  originalName: string,
  mediaType: string,
  request?: Request,
) => {
  const context = await getContext(actorId);
  if (
    context.role !== "VOLUNTEER" ||
    !hasPermission(context, PERMISSIONS.TASK_PROGRESS_SUBMIT)
  ) {
    throw new AppError("You cannot upload task evidence", 403);
  }
  const submission = await prisma.taskProgressSubmission.findUnique({
    where: { id: submissionId },
    include: { taskAssignment: { include: taskAssignmentInclude } },
  });
  if (!submission) throw new AppError("Progress submission not found", 404);
  const assignment = submission.taskAssignment;
  if (
    submission.submittedById !== actorId ||
    assignment.volunteerAssignment.volunteer.person.user?.id !== actorId
  ) {
    throw new AppError("Progress submission not found", 404);
  }
  if (submission.status !== "SUBMITTED") {
    throw new AppError("Evidence can only be added before supervisor review", 409);
  }

  const stored = await storeTaskEvidence(data, originalName, mediaType);
  try {
    return await prisma.$transaction(async (tx) => {
      const evidence = await tx.taskProgressEvidence.create({
        data: {
          submissionId,
          storageKey: stored.storageKey,
          originalName: stored.originalName,
          mediaType: stored.mediaType,
          byteSize: stored.byteSize,
          sha256: stored.sha256,
        },
        select: {
          id: true,
          originalName: true,
          mediaType: true,
          byteSize: true,
          sha256: true,
          uploadedAt: true,
        },
      });
      await createAuditLog(tx, {
        actorId,
        action: "CREATE",
        entity: "TASK_PROGRESS_EVIDENCE",
        entityId: evidence.id,
        ...(request ? { request } : {}),
        scope: {
          areaId: assignment.task.project.areaId,
          branchId: assignment.volunteerAssignment.branchId,
        },
        newValues: {
          submissionId,
          mediaType: evidence.mediaType,
          byteSize: evidence.byteSize,
          sha256: evidence.sha256,
        },
      });
      return evidence;
    });
  } catch (error) {
    try {
      await removeTaskEvidence(stored.storageKey);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Evidence persistence failed and temporary-file cleanup also failed",
      );
    }
    throw error;
  }
};

export const downloadTaskEvidence = async (
  actorId: string,
  evidenceId: string,
) => {
  const evidence = await prisma.taskProgressEvidence.findUnique({
    where: { id: evidenceId },
    include: { submission: { select: { id: true, taskAssignmentId: true } } },
  });
  if (!evidence) throw new AppError("Evidence not found", 404);
  await assertCanReadAssignment(actorId, evidence.submission.taskAssignmentId);
  return {
    data: await readTaskEvidence(evidence.storageKey),
    originalName: evidence.originalName,
    mediaType: evidence.mediaType,
  };
};

export const listMyTaskProgress = async (actorId: string) => {
  const context = await getContext(actorId);
  if (
    context.role !== "VOLUNTEER" ||
    !hasPermission(context, PERMISSIONS.TASK_PROGRESS_SUBMIT)
  ) {
    throw new AppError("You cannot view volunteer task submissions", 403);
  }
  return prisma.taskProgressSubmission.findMany({
    where: { submittedById: actorId },
    include: {
      taskAssignment: {
        include: {
          task: {
            select: {
              id: true,
              title: true,
              department: { select: { id: true, name: true, code: true } },
              project: { select: { id: true, name: true } },
            },
          },
        },
      },
      reviews: {
        select: {
          decision: true,
          notes: true,
          reviewedAt: true,
          reviewer: {
            select: { id: true, firstName: true, middleName: true, lastName: true },
          },
        },
      },
      evidence: {
        select: { id: true, originalName: true, mediaType: true, byteSize: true, uploadedAt: true },
      },
    },
    orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
  });
};

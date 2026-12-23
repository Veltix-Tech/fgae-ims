import { AssignmentStatus, Prisma } from "@prisma/client";

import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import financeRepository from "../finance/finance.prisma.repository.js";
import type { VolunteerAllowanceSubmissionInput } from "./volunteerAllowance.schema.js";

const getCurrentDate = () =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Addis_Ababa",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())}T00:00:00.000Z`,
  );

const eligibleAssignmentWhere = (volunteerId: string, id?: string) => ({
  ...(id ? { id } : {}),
  volunteerId,
  status: AssignmentStatus.ACTIVE,
  startDate: { lte: getCurrentDate() },
  OR: [{ endDate: null }, { endDate: { gte: getCurrentDate() } }],
});

const assignmentSelect = {
  id: true,
  startDate: true,
  endDate: true,
  status: true,
  project: { select: { id: true, name: true } },
  branch: { select: { id: true, code: true, name: true } },
} satisfies Prisma.VolunteerAssignmentSelect;

const requestSelect = {
  id: true,
  volunteerId: true,
  volunteerAssignmentId: true,
  amount: true,
  currency: true,
  reason: true,
  status: true,
  submittedAt: true,
  updatedAt: true,
  volunteerAssignment: { select: assignmentSelect },
  reviews: {
    orderBy: { createdAt: "asc" as const },
    select: {
      reviewerId: true,
      reviewer: {
        select: {
          id: true,
          person: { select: { firstName: true, lastName: true } },
        },
      },
      stage: true,
      action: true,
      reason: true,
      createdAt: true,
    },
  },
} satisfies Prisma.AllowanceRequestSelect;

type RequestRecord = Prisma.AllowanceRequestGetPayload<{
  select: typeof requestSelect;
}>;

const getVolunteerId = async (userId: string) => {
  const volunteer = await prisma.volunteer.findFirst({
    where: { person: { user: { id: userId, status: "ACTIVE" } } },
    select: { id: true },
  });
  if (!volunteer) throw new AppError("Volunteer profile not found", 404);
  return volunteer.id;
};

const toResponse = (request: RequestRecord) => ({
  ...request,
  amount: Number(request.amount),
});

export const listMyActiveAssignments = async (userId: string) => {
  const volunteerId = await getVolunteerId(userId);
  return prisma.volunteerAssignment.findMany({
    where: eligibleAssignmentWhere(volunteerId),
    select: assignmentSelect,
    orderBy: { startDate: "desc" },
  });
};

export const submitMyAllowanceRequest = async (
  userId: string,
  input: VolunteerAllowanceSubmissionInput,
) => {
  const volunteerId = await getVolunteerId(userId);
  const assignment = await prisma.volunteerAssignment.findFirst({
    where: eligibleAssignmentWhere(volunteerId, input.volunteerAssignmentId),
    select: { id: true },
  });
  if (!assignment) {
    throw new AppError(
      "The selected volunteer assignment is not currently eligible.",
      400,
    );
  }

  return financeRepository.create({ ...input, requestedById: userId });
};

export const listMyAllowanceRequests = async (userId: string) => {
  const volunteerId = await getVolunteerId(userId);
  const requests = await prisma.allowanceRequest.findMany({
    where: { requestedById: userId, volunteerId },
    select: requestSelect,
    orderBy: { submittedAt: "desc" },
  });
  return requests.map(toResponse);
};

export const getMyAllowanceRequest = async (userId: string, requestId: string) => {
  const volunteerId = await getVolunteerId(userId);
  const request = await prisma.allowanceRequest.findFirst({
    where: { id: requestId, requestedById: userId, volunteerId },
    select: requestSelect,
  });
  if (!request) throw new AppError("Allowance request not found", 404);
  return toResponse(request);
};

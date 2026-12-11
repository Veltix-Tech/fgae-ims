import prisma from "../../config/db.js";
import type { Prisma } from "@prisma/client";
import { AppError } from "../../utils/AppError.js";

import type {
  CreateAreaInput,
  UpdateAreaInput,
} from "./areas.schema.js";

const omitUndefined = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== undefined),
  );

export interface AreaListScope {
  isSuperAdmin: boolean;
  areaIds: readonly string[];
}

// CREATE AREA
export const createArea = async (data: CreateAreaInput) => {
  const organization = await prisma.organization.findUnique({
    where: { id: data.organizationId },
    select: { id: true },
  });

  if (!organization) {
    throw new AppError("Organization not found", 404);
  }

  return prisma.area.create({
    data: {
      ...omitUndefined(data),
      status: data.status ?? "ACTIVE",
    } as Prisma.AreaUncheckedCreateInput,
    include: {
      organization: true,
    },
  });
};

// LIST AREAS
export const getAllAreas = async (scope: AreaListScope) => {
  return prisma.area.findMany({
    where: scope.isSuperAdmin
      ? {}
      : { id: { in: [...scope.areaIds] } },
    include: {
      organization: true,
      _count: {
        select: {
          branches: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
};

// GET AREA BY ID
export const getAreaById = async (id: string) => {
  const area = await prisma.area.findUnique({
    where: { id },
    include: {
      organization: true,
      branches: true,
    },
  });

  if (!area) {
    throw new AppError("Area not found", 404);
  }

  return area;
};

// UPDATE AREA
export const updateArea = async (
  id: string,
  data: UpdateAreaInput,
) => {
  const existing = await prisma.area.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new AppError("Area not found", 404);
  }

  return prisma.area.update({
    where: { id },
    data: omitUndefined(data) as Prisma.AreaUncheckedUpdateInput,
    include: {
      organization: true,
    },
  });
};

// DELETE AREA
export const deleteArea = async (id: string) => {
  const existing = await prisma.area.findUnique({
    where: { id },
    select: {
      id: true,
      _count: {
        select: {
          branches: true,
          assignments: true,
          projects: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError("Area not found", 404);
  }

  const hasRelatedRecords =
    existing._count.branches > 0 ||
    existing._count.assignments > 0 ||
    existing._count.projects > 0;

  if (hasRelatedRecords) {
    throw new AppError(
      "Cannot delete an area that has branches, assignments, or projects",
      409,
    );
  }

  return prisma.area.delete({
    where: { id },
  });
};

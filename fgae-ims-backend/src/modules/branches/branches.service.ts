
import prisma from "../../config/db.js";
import type { Prisma } from "@prisma/client";
import { AppError } from "../../utils/AppError.js";

import type {
  CreateOrganizationInput,
  UpdateOrganizationInput,
  CreateBranchInput,
  UpdateBranchInput,
} from "./branches.schema.js";

const omitUndefined = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== undefined)
  );

// ========================================
// ORGANIZATION SERVICES
// ========================================

export const createOrganization = async (
  data: CreateOrganizationInput
) => {
  return prisma.organization.create({
    data: {
      ...omitUndefined(data),
      status: data.status ?? "ACTIVE",
    } as Prisma.OrganizationUncheckedCreateInput,
  });
};

export const getAllOrganizations = async () => {
  return prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
  });
};

export const getOrganizationById = async (id: string) => {
  const organization = await prisma.organization.findUnique({
    where: { id },
    include: {
      areas: {
        include: { branches: true },
      },
    },
  });

  if (!organization) {
    throw new AppError("Organization not found", 404);
  }

  return organization;
};

export const updateOrganization = async (
  id: string,
  data: UpdateOrganizationInput
) => {
  const existing = await prisma.organization.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new AppError("Organization not found", 404);
  }

  return prisma.organization.update({
    where: { id },
    data: omitUndefined(data) as Prisma.OrganizationUncheckedUpdateInput,
  });
};

export const deleteOrganization = async (id: string) => {
  const existing = await prisma.organization.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new AppError("Organization not found", 404);
  }

  return prisma.organization.delete({
    where: { id },
  });
};

// ========================================
// BRANCH SERVICES
// ========================================

export const createBranch = async (
  data: CreateBranchInput
) => {
  const area = await prisma.area.findUnique({
    where: { id: data.areaId },
  });

  if (!area) {
    throw new AppError("Area not found", 404);
  }

  return prisma.branch.create({
    data: {
      ...omitUndefined(data),
      status: data.status ?? "ACTIVE",
    } as Prisma.BranchUncheckedCreateInput,
    include: { area: true },
  });
};

// Branch listing scope

export interface BranchListScope {
  isSuperAdmin: boolean;
  areaIds: readonly string[];
  branchIds: readonly string[];
}

export const getAllBranches = async (
  scope: BranchListScope
) => {
  const scopeConditions: Prisma.BranchWhereInput[] = [];

  if (scope.areaIds.length > 0) {
    scopeConditions.push({
      areaId: { in: [...scope.areaIds] },
    });
  }

  if (scope.branchIds.length > 0) {
    scopeConditions.push({
      id: { in: [...scope.branchIds] },
    });
  }

  const where: Prisma.BranchWhereInput = scope.isSuperAdmin
  ? {}
  : scopeConditions.length > 0
    ? { OR: scopeConditions }
    : { id: { in: [] } };

return prisma.branch.findMany({
  where,
  include: { area: true },
  orderBy: { createdAt: "desc" },
});
};

/**
 * The public registration form only needs a safe branch identifier and label.
 * Keep the projection deliberately narrow and require the parent area to be
 * active so archived organizational units cannot be selected for registration.
 */
export const getPublicBranchOptions = async () => {
  return prisma.branch.findMany({
    where: {
      status: "ACTIVE",
      area: { status: "ACTIVE" },
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
};

export const getBranchById = async (id: string) => {
  const branch = await prisma.branch.findUnique({
    where: { id },
    include: {
      area: {
        include: { organization: true },
      },
    },
  });

  if (!branch) {
    throw new AppError("Branch not found", 404);
  }

  return branch;
};

export const updateBranch = async (
  id: string,
  data: UpdateBranchInput
) => {
  const existing = await prisma.branch.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new AppError("Branch not found", 404);
  }

  return prisma.branch.update({
    where: { id },
    data: omitUndefined(data) as Prisma.BranchUncheckedUpdateInput,
    include: { area: true },
  });
};

export const deleteBranch = async (id: string) => {
  const existing = await prisma.branch.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new AppError("Branch not found", 404);
  }

  return prisma.branch.delete({
    where: { id },
  });
};

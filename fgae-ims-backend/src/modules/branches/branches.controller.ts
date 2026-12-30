import { loadAccessContext } from "../auth/accessService.js";
import { ROLES } from "../auth/rolePermissions.js";
import type { Request, RequestHandler } from "express";
import { AppError } from "../../utils/AppError.js";

import {
  createOrganization,
  getAllOrganizations,
  getOrganizationById,
  updateOrganization,
  deleteOrganization,
  createBranch,
  getAllBranches,
  getPublicBranchOptions,
  getBranchById,
  updateBranch,
  deleteBranch,
} from "./branches.service.js";

const getRouteId = (req: Request): string => {
  const id = req.params.id;

  if (typeof id !== "string") {
    throw new AppError("Invalid resource ID", 400);
  }

  return id;
};

// ORGANIZATION CONTROLLERS

export const createOrganizationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const organization = await createOrganization(req.body);
    res.status(201).json(organization);
  } catch (error) {
    next(error);
  }
};

export const getAllOrganizationsController: RequestHandler = async (
  _req,
  res,
  next
) => {
  try {
    const organizations = await getAllOrganizations();
    res.status(200).json(organizations);
  } catch (error) {
    next(error);
  }
};

export const getOrganizationByIdController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const organization = await getOrganizationById(getRouteId(req));
    res.status(200).json(organization);
  } catch (error) {
    next(error);
  }
};

export const updateOrganizationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const organization = await updateOrganization(
      getRouteId(req),
      req.body
    );
    res.status(200).json(organization);
  } catch (error) {
    next(error);
  }
};

export const deleteOrganizationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    await deleteOrganization(getRouteId(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

// BRANCH CONTROLLERS

export const getPublicBranchOptionsController: RequestHandler = async (
  _req,
  res,
  next,
) => {
  try {
    res.status(200).json({
      success: true,
      data: await getPublicBranchOptions(),
    });
  } catch (error) {
    next(error);
  }
};

export const createBranchController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const branch = await createBranch(req.body);
    res.status(201).json(branch);
  } catch (error) {
    next(error);
  }
};

export const getAllBranchesController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const userId = req.auth?.userId;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const context = await loadAccessContext(userId);

    if (!context) {
      throw new AppError("Active user access required", 403);
    }

    const branches = await getAllBranches({
      isSuperAdmin: context.role === ROLES.SUPER_ADMIN,
      areaIds: context.areaIds,
      branchIds: context.branchIds,
    });

    res.status(200).json(branches);
  } catch (error) {
    next(error);
  }
};

export const getBranchByIdController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const branch = await getBranchById(getRouteId(req));
    res.status(200).json(branch);
  } catch (error) {
    next(error);
  }
};

export const updateBranchController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const branch = await updateBranch(getRouteId(req), req.body);
    res.status(200).json(branch);
  } catch (error) {
    next(error);
  }
};

export const deleteBranchController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    await deleteBranch(getRouteId(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

import type { Request, RequestHandler } from "express";
import { AppError } from "../../utils/AppError.js";
import { ROLES } from "../auth/rolePermissions.js";
import { loadAccessContext } from "../auth/accessService.js";

import {
  createArea,
  getAllAreas,
  getAreaById,
  updateArea,
  deleteArea,
} from "./areas.service.js";

const getRouteId = (req: Request): string => {
  const id = req.params.id;

  if (typeof id !== "string") {
    throw new AppError("Invalid area ID", 400);
  }

  return id;
};

// CREATE AREA
export const createAreaController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const area = await createArea(req.body);
    res.status(201).json(area);
  } catch (error) {
    next(error);
  }
};

// LIST AREAS WITH AUTHENTICATED USER SCOPE
export const getAllAreasController: RequestHandler = async (
  req,
  res,
  next,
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

    const areas = await getAllAreas({
      isSuperAdmin: context.role === ROLES.SUPER_ADMIN,
      areaIds: context.areaIds,
    });

    res.status(200).json(areas);
  } catch (error) {
    next(error);
  }
};

// GET AREA BY ID
export const getAreaByIdController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const area = await getAreaById(getRouteId(req));
    res.status(200).json(area);
  } catch (error) {
    next(error);
  }
};

// UPDATE AREA
export const updateAreaController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const area = await updateArea(getRouteId(req), req.body);
    res.status(200).json(area);
  } catch (error) {
    next(error);
  }
};

// DELETE AREA
export const deleteAreaController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    await deleteArea(getRouteId(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

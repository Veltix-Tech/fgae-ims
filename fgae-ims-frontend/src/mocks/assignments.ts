import { AreaError } from "../services/contracts/areas";
import {
  canReadAssignments,
  type AssignmentService,
} from "../services/contracts/assignments";
import { authService } from "./auth";

export const assignmentService: AssignmentService = {
  async load(page = 1, limit = 100, signal) {
    const identity = await authService.restore(signal);
    if (!identity || !canReadAssignments(identity))
      throw new AreaError("FORBIDDEN");
    return {
      identity,
      records: [],
      branches: [],
      pagination: { page, limit, total: 0, totalPages: 0 },
    };
  },
  async detail() {
    throw new AreaError("NOT_FOUND");
  },
  async options() {
    return {
      projects: [],
      branches: [],
      volunteers: [],
      supervisors: [],
      facilities: [],
      facilitiesAvailable: false,
      supervisorsComplete: false,
    };
  },
  async create() {
    throw new AreaError("UNAVAILABLE");
  },
  async update() {
    throw new AreaError("UNAVAILABLE");
  },
  async complete() {
    throw new AreaError("UNAVAILABLE");
  },
  async terminate() {
    throw new AreaError("UNAVAILABLE");
  },
};

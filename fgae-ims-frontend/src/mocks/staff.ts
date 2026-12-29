import { authService } from "./auth";
import { canReadHr, HrError } from "../services/contracts/hr-overview";
import type { StaffService } from "../services/contracts/staff";

export const staffService: StaffService = {
  async load(_input, signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new HrError("SESSION_EXPIRED");
    if (!canReadHr(identity)) throw new HrError("FORBIDDEN");
    return {
      identity,
      records: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
  },
  async detail(_id, signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new HrError("SESSION_EXPIRED");
    throw new HrError("UNAVAILABLE");
  },
  async create(_input, signal) {
    const identity = await authService.restore(signal);
    if (!identity) throw new HrError("SESSION_EXPIRED");
    throw new HrError("UNAVAILABLE");
  },
  async options(_signal) {
    throw new HrError("UNAVAILABLE");
  },
  async importPreview(_file, _signal) {
    throw new HrError("UNAVAILABLE");
  },
  async importConfirm(_rows, _signal) {
    throw new HrError("UNAVAILABLE");
  },
  async downloadImportTemplate(_signal) {
    throw new HrError("UNAVAILABLE");
  },
  async exportRecords(_ids, _signal) {
    throw new HrError("UNAVAILABLE");
  },
};

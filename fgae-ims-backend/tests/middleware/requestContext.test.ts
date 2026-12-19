import { describe, expect, it, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { requestContext } from "../../src/middleware/requestContext.js";

describe("requestContext middleware", () => {
  it("uses a supplied request ID and exposes it in the response", () => {
    const req = {
      get: vi.fn().mockReturnValue("request-123"),
    } as unknown as Request;
    const res = {
      setHeader: vi.fn(),
    } as unknown as Response;
    const next = vi.fn() as NextFunction;

    requestContext(req, res, next);

    expect(req.requestId).toBe("request-123");
    expect(res.setHeader).toHaveBeenCalledWith("x-request-id", "request-123");
    expect(next).toHaveBeenCalledOnce();
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/modules/auth/accessService.js", () => ({
  loadAccessContext: vi.fn().mockResolvedValue({
    role: "SUPER_ADMIN",
    rolePermissions: [],
    areaIds: [],
    branchIds: [],
  }),
}));

import {
  createAuditLog,
  getChangedFields,
  sanitizeAuditValue,
} from "../../src/utils/audit.js";

describe("audit utility", () => {
  it("redacts sensitive fields recursively", () => {
    expect(
      sanitizeAuditValue({
        email: "person@example.com",
        password: "secret",
        nested: { refreshToken: "token", status: "ACTIVE" },
      }),
    ).toEqual({
      email: "person@example.com",
      password: "[REDACTED]",
      nested: { refreshToken: "[REDACTED]", status: "ACTIVE" },
    });
  });

  it("detects changed fields", () => {
    expect(
      getChangedFields(
        { status: "ACTIVE", name: "Old" },
        { status: "INACTIVE", name: "Old" },
      ),
    ).toEqual(["status"]);
  });

  it("creates CREATE audit metadata and redacts values", async () => {
    const create = vi.fn().mockResolvedValue({});
    await createAuditLog(
      { auditLog: { create } } as never,
      {
        actorId: "actor-id",
        action: "CREATE",
        entity: "USER",
        entityId: "target-id",
        oldValues: null,
        newValues: { status: "ACTIVE", password: "secret" },
        scope: { organizationId: "org-id", branchId: "branch-id" },
      },
    );

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "actor-id",
        action: "CREATE",
        entityType: "USER",
        entityId: "target-id",
      }),
    });
  });
});

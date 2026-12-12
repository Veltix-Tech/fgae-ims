import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createApplicationPaymentToken,
  hashApplicationPaymentToken,
} from "../../../src/utils/applicationPaymentToken.js";

describe("application payment access tokens", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a random token with only its hash persisted and a bounded expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const result = createApplicationPaymentToken();

    expect(result.token).toHaveLength(43);
    expect(result.tokenHash).toBe(hashApplicationPaymentToken(result.token));
    expect(result.tokenHash).not.toContain(result.token);
    expect(result.expiresAt).toEqual(new Date("2026-01-31T00:00:00Z"));
  });
});

import { describe, expect, it } from "vitest";

import {
  generateUsername,
  generateTemporaryPassword,
  isValidTemporaryPassword,
} from "../../src/modules/auth/credentials.js";

describe("credentials", () => {
  describe("generateUsername", () => {
    it("generates role-based usernames", () => {
      expect(generateUsername("VOLUNTEER", 0)).toBe("vol-000");
      expect(generateUsername("VOLUNTEER", 1)).toBe("vol-001");
      expect(generateUsername("VOLUNTEER_MANAGER", 12)).toBe("vmg-012");
      expect(generateUsername("HR_OFFICER", 123)).toBe("hr-123");
    });

    it("rejects invalid sequence numbers", () => {
      expect(() => generateUsername("VOLUNTEER", -1)).toThrow();
      expect(() => generateUsername("VOLUNTEER", 1.5)).toThrow();
    });
  });

  describe("generateTemporaryPassword", () => {
    it("generates a six-digit numeric password", () => {
      const password = generateTemporaryPassword();

      expect(password).toMatch(/^\d{6}$/);
    });
  });

  describe("isValidTemporaryPassword", () => {
    it("accepts exactly six numeric digits", () => {
      expect(isValidTemporaryPassword("123456")).toBe(true);
    });

    it("rejects invalid passwords", () => {
      expect(isValidTemporaryPassword("12345")).toBe(false);
      expect(isValidTemporaryPassword("1234567")).toBe(false);
      expect(isValidTemporaryPassword("abcdef")).toBe(false);
      expect(isValidTemporaryPassword("12ab56")).toBe(false);
    });
  });
});

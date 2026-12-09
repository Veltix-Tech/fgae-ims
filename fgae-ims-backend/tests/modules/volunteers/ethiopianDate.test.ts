import { describe, expect, it } from "vitest";

import {
  calculateAge,
  ethiopianDateToGregorian,
  getEthiopiaCurrentDate,
} from "../../../src/modules/volunteers/ethiopianDate.js";

describe("Ethiopian date conversion", () => {
  it("converts an Ethiopian date to its Gregorian equivalent", () => {
    expect(ethiopianDateToGregorian("2010/05/15")).toBe(
      "2018-01-23"
    );
  });

  it("accepts six Pagume days only in leap years", () => {
    expect(ethiopianDateToGregorian("2012/13/06")).toBe(
      "2020-09-10"
    );
    expect(ethiopianDateToGregorian("2011/13/06")).toBeNull();
  });

  it.each([
    "2010/00/01",
    "2010/14/01",
    "2010/01/00",
    "2010/01/31",
    "2010/13/06",
    "0000/01/01",
    "2010-05-15",
    "2010/5/15",
  ])("rejects invalid Ethiopian date %s", (value) => {
    expect(ethiopianDateToGregorian(value)).toBeNull();
  });
});

describe("age calculation in Ethiopia timezone", () => {
  it("calculates age based on the Addis Ababa calendar date", () => {
    const now = new Date("2026-01-01T21:30:00.000Z");
    const currentDate = getEthiopiaCurrentDate(now);

    expect(currentDate).toBe("2026-01-02");
    expect(calculateAge("2008-01-02", currentDate)).toBe(18);
    expect(calculateAge("2008-01-03", currentDate)).toBe(17);
  });
});

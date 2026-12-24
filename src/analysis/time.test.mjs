import { describe, expect, it } from "vitest";
import { isDay } from "./time.mjs";

describe("isDay", () => {
  it.each(["2027-01-01", "2027-12-31", "2028-02-29"])("%s is a day", (day) => {
    expect(isDay(day)).toBe(true);
  });

  it.each(["2027-13-01","2027-00-10","2027-01-00","2027-01-32","2027-02-30","2027-1-5","2027-01-15T00:00:00Z","2027-02-29","","soon"])("%s is not, and does not throw", (day) => {
    expect(isDay(day)).toBe(false);
  });

  it("nothing else is either", () => {
    expect([undefined, null, 20270101, new Date()].map(isDay)).toEqual([false, false, false, false]);
  });
});

import { describe, expect, it } from "vitest";
import { etStamp, isDay, sourceDay } from "./time.mjs";

describe("etStamp", () => {
  // The form the app's one-page Outlook prints; the trim looks for it there.
  it.each([
    ["2027-01-04T19:12:00.000Z", "Jan 4, 2027, 14:12 ET"],
    ["2027-07-05T04:05:00.000Z", "Jul 5, 2027, 00:05 ET"],
    ["2027-01-05T01:30:00.000Z", "Jan 4, 2027, 20:30 ET"],
  ])("%s is %s", (at, stamp) => {
    expect(etStamp(at)).toBe(stamp);
  });
});

describe("sourceDay", () => {
  it.each([
    ["a date with no time is that date", "2026-12-09T00:00:00.000Z", "2026-12-09"],
    ["however it is written", "2026-12-09T00:00Z", "2026-12-09"],
    ["a time in the evening there is that evening's date", "2026-12-09T00:00:01Z", "2026-12-08"],
    ["and so in summer", "2026-07-09T03:59:00Z", "2026-07-08"],
  ])("%s", (_name, at, day) => {
    expect(sourceDay(at)).toBe(day);
  });
});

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

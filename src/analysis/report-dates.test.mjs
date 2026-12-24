import { describe, expect, it } from "vitest";
import { nextReportOf, withReportDates } from "./report-dates.mjs";
import { reportOf } from "./trim.mjs";

const url = (day) => `https://www.sec.gov/Archives/edgar/data/1/${day}.htm`;
const rows = (...days) => days.map((date) => ({ date, timing: "before the open", url: url(date) }));
const HELD = rows("2026-10-13", "2026-07-14", "2026-04-14", "2026-01-13");
const AFTER = rows("2027-01-14", "2026-10-13", "2026-07-14", "2026-04-14");
const SPENT = { announced: false, unread: true, cutDate: "2027-04-06", source: url("2026-04-14") };

const ANNOUNCED = { announced: true, date: "2027-01-14", timing: "before the open", source: url("x") };
const CUT = { announced: false, cutDate: "2027-01-06", source: url("x") };

describe("a stored next report", () => {
  it.each([
    ["an announced date", ANNOUNCED],
    ["an unannounced one with the day its projections come off", CUT],
    ["an unannounced one with the day it was looked for", { announced: false, checkedOn: "2026-12-24", source: url("x") }],
    ["one nobody looked for", { announced: false, source: url("x") }],
  ])("stands until its report is in: %s", (_name, next) => {
    expect(nextReportOf(next, HELD)).toBe(next);
  });

  it.each([
    ["the announced day", ANNOUNCED],
    ["an announced day the company came out a week before", { ...ANNOUNCED, date: "2027-01-21" }],
    ["an unannounced one", CUT],
    ["one that was looked for", { announced: false, checkedOn: "2026-12-24", source: url("x") }],
  ])("is spent once it is, and the next one is guarded from a week before last year's: %s", (_name, next) => {
    expect(nextReportOf(next, AFTER)).toEqual(SPENT);
  });

  it("stands when it is already the one after the newest report", () => {
    const april = { ...ANNOUNCED, date: "2027-04-13" };
    expect(nextReportOf(april, AFTER)).toBe(april);
  });

  it("has no day to guard when the list does not go back a year", () => {
    expect(nextReportOf(ANNOUNCED, AFTER.slice(0, 3))).toEqual({ announced: false, unread: true });
  });
});

describe("the dates an analysis is trimmed against", () => {
  it("are the newest report's and the next one's, with no hand on either", () => {
    const stock = withReportDates({ ticker: "JPM", company: "JPMorgan Chase & Co.", next: ANNOUNCED }, AFTER);
    expect.soft(stock.last).toEqual({ date: "2027-01-14", source: url("2027-01-14") });
    expect.soft(reportOf(stock)).toEqual({ cutAt: "2027-04-06T04:00:00.000Z", lastOver: "2027-01-15T05:00:00.000Z", printed: null });
  });
});

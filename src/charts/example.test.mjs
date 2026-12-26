/**
 * The home page's example by the day it is built (stock-analyst-platform#4746, ADR 1211 Decision 3): each
 * projection leaves the day before its date, and everything that draws the example follows. Every case names
 * its own day. Scenario-grain (conventions.md §Testing, ADR 0062).
 */
import { describe, expect, it } from "vitest";

import { buildDay, datesShown, isoFromWords, shownOn } from "./example.mjs";
import { coneSvg } from "./hero-deck-svg.mjs";
import { EXAMPLE_DAYS, exampleOn, READ_DAY, READ_DAY_WORDS } from "./site-fixture.mjs";
import READ from "../data/home-read.json" with { type: "json" };

const days = (example) => example.horizons.map((h) => h.horizon);
/** A read whose dates never change, with and without a 6-month price. */
const H = { near: { horizon: "near", price: 112, ends: "2027-01-05" }, mid: { horizon: "mid", price: 121, ends: "2027-03-23" }, far: { horizon: "far", price: 125, ends: "2027-06-23" } };
const CONE = Object.values(H).map(({ horizon, ends }, i) => ({ horizon, ends, pct: 5 + i }));
const readWith = (...keys) => ({ outlook: { horizons: keys.map((k) => H[k]) }, options: { cone: CONE } });
/** The committed read's own two days: the 2-week price leaves, then the 3-month one. */
const [, FIRST_LEAVES, ALL_LEAVE] = EXAMPLE_DAYS;
const MID = READ.outlook.horizons.find((h) => h.horizon === "mid");

describe("which projections a day's build shows", () => {
  it("takes 2 weeks off the day before its date, and every price with the 3-month one", () => {
    for (const [read, day, shown, ranges] of [
      [readWith("near", "mid"), "2027-01-03", ["near", "mid"], ["near", "mid", "far"]],
      [readWith("near", "mid"), "2027-01-04", ["mid"], ["mid", "far"]],
      [readWith("near", "mid"), "2027-03-21", ["mid"], ["mid", "far"]],
      [readWith("near", "mid"), "2027-03-22", [], ["far"]],
      [readWith("near", "mid", "far"), "2027-01-03", ["near", "mid", "far"], ["near", "mid", "far"]],
      [readWith("near", "mid", "far"), "2027-03-21", ["mid", "far"], ["mid", "far"]],
      [readWith("near", "mid", "far"), "2027-03-22", [], ["far"]],
      [readWith("near", "mid", "far"), "2027-06-22", [], []],
    ]) {
      const got = shownOn(read, day);
      const where = `${read.outlook.horizons.length} prices, ${day}`;
      expect.soft(got.horizons.map((h) => h.horizon), where).toEqual(shown);
      expect.soft(got.cone.map((h) => h.horizon), `${where}: an options range is the market's date and leaves on its own`).toEqual(ranges);
      expect.soft([...got.horizons, ...got.gone], `${where}: the file's own rows, none lost`).toHaveLength(read.outlook.horizons.length);
    }
  });

  it("names the days the committed example changes on, and shows no date that has arrived on any of them", () => {
    expect.soft(EXAMPLE_DAYS).toHaveLength(3);
    expect.soft(EXAMPLE_DAYS[0]).toBe(READ_DAY);
    expect.soft(ALL_LEAVE < MID.ends).toBe(true);
    for (const day of EXAMPLE_DAYS) expect.soft(exampleOn(day).horizons.every((h) => h.ends > day), day).toBe(true);
    expect.soft(EXAMPLE_DAYS.map((d) => days(exampleOn(d)).filter((h) => h !== "far"))).toEqual([["near", "mid"], ["mid"], []]);
  });

  it("changes no word and no picture name before the first price leaves, and then changes them together", () => {
    const before = exampleOn(READ_DAY);
    expect.soft(before).toMatchObject({
      dated: false,
      stamp: `${READ_DAY_WORDS}, ${READ.readTimeET}`,
      caption: `A real Premium analysis of ${READ.ticker}, as it read on ${READ_DAY_WORDS}.`,
      shareFile: `og-card-analysis-${READ_DAY}.png`,
    });
    // Growth's words on #4746. A no-break space keeps "Jan 5" on one line.
    const after = exampleOn(FIRST_LEAVES);
    const first = READ.outlook.horizons[0];
    expect.soft(after).toMatchObject({ dated: true, stamp: `Example, ${READ_DAY_WORDS}`, shareFile: `og-card-analysis-${READ_DAY}-to-${MID.ends}.png` });
    expect.soft(after.caption).toMatch(new RegExp(`^A real Premium analysis of ${READ.ticker} from ${READ_DAY_WORDS}\\. Its first price, \\$${first.price}, was for [A-Z][a-z]{2}\u00a0\\d{1,2}\\. A price leaves the drawing when its date arrives\\.$`));
    expect.soft(exampleOn(ALL_LEAVE).caption, "still the first price").toBe(after.caption);
    expect.soft(exampleOn(ALL_LEAVE).shareFile).toBe(`og-card-analysis-${READ_DAY}-price-only.png`);
  });

  it("takes the day from New York's clock, or from EXAMPLE_DAY, and refuses one that is no date", () => {
    expect.soft(buildDay({}, new Date("2027-01-04T04:59:00Z")), "still Jan 3 in New York").toBe("2027-01-03");
    expect.soft(buildDay({}, new Date("2027-01-04T05:00:00Z"))).toBe("2027-01-04");
    expect.soft(buildDay({ EXAMPLE_DAY: "" }, new Date("2027-01-04T12:00:00Z"))).toBe("2027-01-04");
    expect.soft(buildDay({ EXAMPLE_DAY: "2027-03-23" })).toBe("2027-03-23");
    expect.soft(() => buildDay({ EXAMPLE_DAY: "Jan 4" })).toThrow(/EXAMPLE_DAY is not a date/);
  });
});

describe("the dates a day's page states ahead of the read", () => {
  it("lists each projection and range still shown, the Earnings card's expiry and the position's", () => {
    const read = { ...readWith("near", "mid"), earnings: { throughExpiry: "Jan 29, 2027" }, readAsOf: "2026-12-18T15:00:00Z" };
    expect(datesShown(read, "2027-01-04").map((d) => [d.iso, d.leaves])).toEqual([
      ["2027-03-23", "2027-03-22"],
      ["2027-03-23", "2027-03-22"],
      ["2027-06-23", "2027-06-22"],
      ["2027-01-29", null],
      ["2027-03-19", null],
    ]);
    expect.soft(datesShown(READ, READ_DAY).every((d) => d.iso !== null), "the committed file states every date").toBe(true);
    expect.soft(isoFromWords("Jan 29, 2027")).toBe("2027-01-29");
    for (const bad of ["Feb 30, 2027", "January 29, 2027", undefined]) expect.soft(isoFromWords(bad), String(bad)).toBeNull();
  });
});

describe("the Options cone finds a horizon by its name", () => {
  it("names each range by its length, and says the date where it said TODAY, once 2 weeks has left", () => {
    const cone = coneSvg({ example: exampleOn(FIRST_LEAVES) });
    const [gone, ...left] = READ.options.cone;
    expect.soft(cone).toMatch(/, then the range options price in: 3 months, plus or minus [\d.]+% through [A-Z][a-z]{2} \d+; 6 months, plus or minus [\d.]+% through [A-Z][a-z]{2} \d+\./);
    for (const h of left) expect.soft(cone).toContain(`±${h.pct.toFixed(1)}%`);
    expect.soft(cone).not.toContain(`±${gone.pct.toFixed(1)}%`);
    expect.soft(cone).not.toMatch(/>TODAY<|\b(near|mid|far)\b/i);
  });

  it("opens nothing from the dot, and still draws, with no horizon left", () => {
    for (const phone of [false, true]) {
      const cone = coneSvg({ phone, example: exampleOn(READ.options.cone.at(-1).ends) });
      expect.soft(cone).toMatch(/aria-label="Price over the month to [A-Z][a-z]{2} \d+, \$[\d.]+\."/);
      expect.soft(cone).not.toMatch(/NaN|undefined|±/);
      expect.soft(cone, "no cone, not even a flat one").not.toContain("<polygon");
      expect.soft(coneSvg({ phone, example: exampleOn(ALL_LEAVE) }), "6 months of range outlives our prices").toContain("<polygon");
    }
  });
});

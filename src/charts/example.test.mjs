/**
 * The home page's example by the day it is built (stock-analyst-platform#4746, ADR 1211 Decision 3): each
 * projection leaves the day before its date, and everything that draws the example follows. Every case names
 * its own day. Scenario-grain (conventions.md §Testing, ADR 0062).
 */
import { describe, expect, it } from "vitest";

import { buildDay, datesShown, isoFromWords, shownOn } from "./example.mjs";
import { analysisCardSvg, ANALYSIS_SIZES, coneSvg } from "./hero-deck-svg.mjs";
import { analysisScreen } from "./phone-screens.mjs";
import { EXAMPLE_DAYS, exampleOn, READ_DAY } from "./site-fixture.mjs";
import READ from "../data/home-read.json" with { type: "json" };

const texts = (svg, cls) => [...svg.matchAll(new RegExp(`class="${cls}(?: [^"]*)?"[^>]*>([^<]*)<`, "g"))].map((m) => m[1]);
const PLACES = ["desk", "phone", "share"];
const days = (example) => example.horizons.map((h) => h.horizon);

describe("which projections a day's build shows", () => {
  it("keeps all three through Jan 3, two from Jan 4, one from Mar 22 and none from Jun 22", () => {
    for (const [day, shown] of [
      ["2026-12-24", ["near", "mid", "far"]],
      ["2027-01-03", ["near", "mid", "far"]],
      ["2027-01-04", ["mid", "far"]],
      ["2027-03-21", ["mid", "far"]],
      ["2027-03-22", ["far"]],
      ["2027-03-23", ["far"]],
      ["2027-06-22", []],
    ]) {
      const example = exampleOn(day);
      expect.soft(days(example), day).toEqual(shown);
      expect.soft(example.cone.map((h) => h.key), `${day}: the options ranges go with their prices`).toEqual(shown);
      expect.soft(example.horizons.every((h) => h.ends > day), `${day}: no date shown has arrived`).toBe(true);
    }
    expect.soft(EXAMPLE_DAYS).toEqual([READ_DAY, "2027-01-04", "2027-03-22", "2027-06-22"]);
    expect.soft(shownOn(READ, "2027-01-04").horizons, "the file's own rows, unchanged").toEqual(READ.outlook.horizons.slice(1));
  });

  it("changes no word and no picture name before Jan 4, and then changes them together", () => {
    const before = exampleOn("2027-01-03");
    expect.soft(before).toMatchObject({
      dated: false,
      stamp: `Dec 18, ${READ.readTimeET}`,
      caption: "A real Premium analysis of AAPL, as it read on Dec 18.",
      shareFile: "og-card-analysis-2026-12-18.png",
    });
    // Growth's words on #4746. A no-break space keeps "Jan 5" on one line.
    const after = exampleOn("2027-01-04");
    expect.soft(after).toMatchObject({
      dated: true,
      stamp: "Example, Dec 18",
      caption: "A real Premium analysis of AAPL from Dec 18. Its first price, $334, was for Jan\u00a05. A price leaves the drawing when its date arrives.",
      shareFile: "og-card-analysis-2026-12-18-to-2027-03-23.png",
    });
    expect.soft(exampleOn("2027-03-23").caption, "still the first price").toBe(after.caption);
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
    expect(datesShown(READ, "2027-01-04").map((d) => [d.iso, d.leaves])).toEqual([
      ["2027-03-23", "2027-03-22"],
      ["2027-06-23", "2027-06-22"],
      ["2027-03-23", "2027-03-22"],
      ["2027-06-23", "2027-06-22"],
      ["2027-01-29", null],
      ["2027-03-19", null],
    ]);
    expect.soft(isoFromWords("Jan 29, 2027")).toBe("2027-01-29");
    for (const bad of ["Feb 30, 2027", "January 29, 2027", undefined]) expect.soft(isoFromWords(bad), String(bad)).toBeNull();
  });
});

describe("the Analysis card once a price has left", () => {
  it("puts the starting price first in the row, with no box, clear of the first projection's", () => {
    for (const day of ["2027-01-04", "2027-03-23"]) {
      const example = exampleOn(day);
      for (const place of PLACES) {
        const svg = analysisCardSvg(place, example);
        const g = ANALYSIS_SIZES[place];
        const where = `${day} ${place}`;
        expect.soft(texts(svg, "k-now"), where).toEqual(["Price Dec 17"]);
        expect.soft(texts(svg, "k-hzv"), where).toEqual(["$328.73", ...example.horizons.map((h) => `$${h.price}`)]);
        const boxes = [...svg.matchAll(/<rect class="k-tile" x="([\d.]+)"/g)].map((m) => Number(m[1]));
        expect.soft(boxes, `${where}: a box means a projection`).toHaveLength(example.horizons.length);
        const startX = Number(/<text class="k-now k-start" x="([\d.]+)"/.exec(svg)[1]);
        expect.soft(startX - g.start.w / 2, where).toBeGreaterThanOrEqual(0);
        expect.soft(startX + g.start.w / 2, `${where}: the start never runs under a box`).toBeLessThanOrEqual(boxes[0]);
        expect.soft(svg.match(/class="k-seg"/g), `${where}: one unbroken line`).toHaveLength(example.horizons.length);
        expect.soft(svg, where).not.toContain("$334");
        expect.soft(svg, where).not.toContain("price $328.73 ·");
      }
    }
  });

  it("draws no price it does not have once every date has arrived", () => {
    const svg = analysisCardSvg("desk", exampleOn("2027-06-22"));
    expect.soft(texts(svg, "k-hzv")).toEqual(["$328.73"]);
    expect.soft(svg).not.toContain("k-tile");
    expect.soft(svg).toContain('aria-label="Daily closes to Dec 17, price $328.73."');
  });
});

describe("the Options cone and the phone find a horizon by its name", () => {
  it("calls March Mid, keeps the two points at their places in time, and says the date where it said TODAY", () => {
    const example = exampleOn("2027-01-04");
    const cone = coneSvg({ example });
    expect.soft(cone).toContain("Price over the month to Dec 17, $328.73, then the range options price in to each horizon: Mid, plus or minus 14.1% through Mar 23; Far, plus or minus 20.1% through Jun 23.");
    expect.soft(cone).not.toContain("±5.5%");
    expect.soft(cone).not.toContain(">TODAY<");
    expect.soft(cone).toContain(">DEC 17<");

    const phone = analysisScreen(example);
    const full = analysisScreen(exampleOn(READ_DAY));
    expect.soft(phone.projected.map((p) => p.x)).toEqual(full.projected.slice(1).map((p) => p.x));
    expect.soft(phone.horizons).toEqual(full.horizons.slice(1));
    expect.soft([full.day, phone.day]).toEqual(["TODAY", "DEC 18"]);
  });

  it("opens nothing from the dot, and still draws, with no horizon left", () => {
    for (const phone of [false, true]) {
      const cone = coneSvg({ phone, example: exampleOn("2027-06-22") });
      expect.soft(cone).toContain('aria-label="Price over the month to Dec 17, $328.73."');
      expect.soft(cone).not.toMatch(/NaN|undefined|±/);
      expect.soft(cone, "no cone, not even a flat one").not.toContain("<polygon");
      expect.soft(coneSvg({ phone, example: exampleOn("2027-06-21") }), "the day before, the last one opens").toContain("<polygon");
    }
  });
});

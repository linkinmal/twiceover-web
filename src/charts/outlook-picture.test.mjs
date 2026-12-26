/**
 * The one drawing of an analysis (stock-analyst-platform#4727). What would regress here: a figure that is not
 * the page's own, a 6-month date where the file has none, a chart that stops at the wrong date, a price that
 * outlives the 3-month one, or a report date on a public page.
 */
import { describe, expect, it } from "vitest";

import { PLACES, outlookPictureSvg, spoken } from "./outlook-picture.mjs";
import { ANALYSIS_TITLE, PICTURE, TICKER, exampleOn, pictureOf, READ_DAY } from "./site-fixture.mjs";
import READ from "../data/home-read.json" with { type: "json" };

const line = [["2026-11-02", 100], ["2026-11-20", 96], ["2026-12-17", 110]];
const near = { horizon: "near", price: "112", ends: "2027-01-05" };
const mid = { horizon: "mid", price: "121", ends: "2027-03-23" };
const far = { horizon: "far", price: "125", ends: "2027-06-23" };
const picture = (...horizons) => ({ ticker: "ABC", readDay: "2026-12-18", line, outlook: { word: "Bullish", from: "110.00", change: "+10.0%", horizons } });
const said = (svg) => svg.replace(/<[^>]*>/g, " ");
const points = (svg) => [...svg.matchAll(/class="op-pt" cx="([\d.]+)"/g)].map((m) => Number(m[1]));
const EVERY = Object.keys(PLACES);

describe("the drawing", () => {
  it("prints the word, the change and the prices as the file gives them, at every size", () => {
    for (const place of EVERY) {
      const svg = outlookPictureSvg(place, picture(near, mid));
      for (const t of ["Bullish", "$110.00", "$121", "by Mar 23", "+10.0%"]) expect.soft(said(svg), `${place}: ${t}`).toContain(t);
      expect.soft(svg, place).not.toMatch(/NaN|undefined|Infinity/);
      expect.soft(svg, place).toContain(`viewBox="0 0 ${PLACES[place].w} ${PLACES[place].h}"`);
    }
  });

  it("ends at 3 months, close to the right edge", () => {
    for (const place of EVERY) {
      const at = points(outlookPictureSvg(place, picture(near, mid)));
      expect.soft(at, place).toHaveLength(2);
      expect.soft(at[1], place).toBeGreaterThan(PLACES[place].w * 0.85);
    }
  });

  it("puts the dates at their real distance: 18 and 95 days", () => {
    const svg = outlookPictureSvg("wide", picture(near, mid));
    const start = Number(/class="op-start" cx="([\d.]+)"/.exec(svg)[1]);
    const [a, b] = points(svg);
    expect((a - start) / (b - start)).toBeCloseTo(18 / 95, 2);
  });

  it("keeps every point inside the frame, for a fall and a four-digit price too", () => {
    const fall = picture({ ...near, price: "1,020" }, { ...mid, price: "980" });
    fall.outlook = { ...fall.outlook, word: "Slightly bearish", from: "1,110.00", change: "−11.7%" };
    fall.line = line.map(([d, v]) => [d, v * 10]);
    for (const p of [picture(near, mid), fall]) for (const place of EVERY) {
      const svg = outlookPictureSvg(place, p);
      const { w, h } = PLACES[place];
      for (const [, x, y] of svg.matchAll(/<circle [^>]*cx="([\d.-]+)" cy="([\d.-]+)"/g)) {
        expect.soft(Number(x), place).toBeGreaterThan(0);
        expect.soft(Number(x), place).toBeLessThan(w);
        expect.soft(Number(y), place).toBeGreaterThan(0);
        expect.soft(Number(y), place).toBeLessThan(h);
      }
    }
  });

  it("labels the price as our projection, without a length, and says nothing of the other dates while they agree", () => {
    for (const place of EVERY) {
      const svg = said(outlookPictureSvg(place, picture(near, mid, far)));
      expect.soft(svg, place).not.toMatch(/for 3 months| first, to |, then /);
      expect.soft(svg.includes("Our projection"), place).toBe(place !== "mini");
    }
  });

  it("says so where the first weeks go the other way, except where the chart needs the room", () => {
    const down = { ...mid, price: "99" };
    const rise = said(outlookPictureSvg("wide", picture(near, down)));
    expect.soft(rise).toContain("Up first, to $112 by Jan 5");
    expect.soft(said(outlookPictureSvg("wide", picture({ ...near, price: "104" }, mid)))).toContain("Down first, to $104 by Jan 5");
    expect.soft(said(outlookPictureSvg("wide", picture({ ...near, price: "110" }, mid))), "unchanged at first is no other way").not.toContain("first, to");
    expect.soft(said(outlookPictureSvg("wide", picture(down))), "the 2-week price has left").not.toContain("first, to");
    for (const place of EVERY) expect.soft(said(outlookPictureSvg(place, picture(near, down))).includes("first, to"), place).toBe(!["mini", "share"].includes(place));
  });

  it("draws no price past 3 months, even from a file that holds one, and says none", () => {
    for (const place of EVERY) expect.soft(outlookPictureSvg(place, picture(near, mid, far)), place).toBe(outlookPictureSvg(place, picture(near, mid)));
  });

  it("names every date of a price in the same ink, and the smallest card only the 3 months", () => {
    for (const place of EVERY) {
      const svg = outlookPictureSvg(place, picture(near, mid, far));
      const dates = [...svg.matchAll(/class="([^"]*op-ax--date[^"]*)"[^>]*>(\w+ \d+)</g)];
      expect.soft(dates.map((m) => m[2]), place).toEqual(place === "mini" ? ["Mar 23"] : ["Jan 5", "Mar 23"]);
      expect.soft(new Set(dates.map((m) => m[1])).size, place).toBe(1);
    }
  });

  it("without a price shows the starting price and the closes, and no word", () => {
    for (const place of EVERY) {
      const svg = outlookPictureSvg(place, picture());
      expect.soft(points(svg), place).toEqual([]);
      expect.soft(said(svg), place).toContain("$110.00");
      expect.soft(svg, place).not.toMatch(/Bullish|10\.0%|NaN|undefined/);
      expect.soft(svg, place).toContain('aria-label="ABC at $110.00, with its daily closes before."');
    }
  });
});

describe("what a screen reader hears", () => {
  it("is the call, then the 2 weeks where they are drawn", () => {
    const call = "Our analysis of ABC: bullish. From $110.00 to $121 by Mar 23, +10.0%.";
    expect.soft(spoken(picture(near, mid).outlook, "ABC")).toBe(`${call} Also on the chart: $112 by Jan 5.`);
    expect.soft(spoken(picture(mid).outlook, "ABC")).toBe(call);
  });
});

describe("the page's example", () => {
  it("is the file's own word, change and prices, in the file's order", () => {
    const { outlook } = pictureOf(exampleOn(READ_DAY));
    expect.soft(outlook.word).toBe(READ.outlook.word);
    expect.soft(outlook.change).toBe(READ.outlook.change);
    expect.soft(outlook.horizons.map((h) => [h.horizon, Number(String(h.price).replace(/,/g, "")), h.ends])).toEqual(READ.outlook.horizons.map((h) => [h.horizon, h.price, h.ends]));
    expect.soft(["near", "mid"].every((k) => READ.outlook.horizons.some((h) => h.horizon === k)), "2 weeks and 3 months are there").toBe(true);
    expect.soft(ANALYSIS_TITLE).toContain(TICKER);
  });

  it("states a change that agrees in sign with the two prices, and a word the product prints", () => {
    const to = READ.outlook.horizons.find((h) => h.horizon === "mid").price;
    expect.soft(READ.outlook.change.startsWith(to >= Number(READ.price.value) ? "+" : "−")).toBe(true);
    expect.soft(READ.outlook.word).toMatch(/^((Slightly b|B)(ullish|earish)|Neutral)$/);
  });

  it("never carries the next report's date", () => {
    for (const place of EVERY) expect.soft(outlookPictureSvg(place, PICTURE), place).not.toMatch(/report/i);
    expect.soft(Object.keys(READ.outlook).sort()).toEqual(["base", "change", "horizons", "reason", "word"]);
  });
});

/**
 * `technicalsPriceSvgBody` — the crowding rule the model deliberately does NOT carry
 * (stock-analyst-platform#3019). `technicals-chart.test.mjs`'s own "KNOWN, MEASURED" test documents
 * that the model still admits both the 50-DMA and 200-DMA on the site's fixture, with their rules
 * 17–18.5px apart — narrower than either level's own two-line label block. This file is where that
 * stops being a defect: the render layer withholds the crowded pair as a unit before it ever reaches
 * markup.
 */
import { describe, expect, it } from "vitest";
import { priceLineChartModel } from "./technicals-chart.mjs";
import { technicalsPriceSvgBody } from "./technicals-svg.mjs";
import { TECHNICALS, TECHNICALS_SERIES } from "./site-fixture.mjs";

/** A crowded case, made from this fixture's own levels: the 50-DMA stated four points above the
 *  200-DMA, closer together than either level's own two-line label block is tall. The pair is built
 *  from the fixture rather than typed, so a monthly refresh of the read keeps the case crowded. */
const CROWDED = { ...TECHNICALS, ma50: (Number(TECHNICALS.ma200) + 4).toFixed(2) };

function svgOf(compact, technicals = CROWDED) {
  const m = priceLineChartModel({ series: TECHNICALS_SERIES, technicals, compact });
  return { m, svg: technicalsPriceSvgBody(m, { compact }) };
}

describe("the site's own fixture, with the pipeline's own moving averages", () => {
  it.each([
    ["desktop", false],
    ["compact", true],
  ])("draws every level the model admits when they do not crowd (%s)", (_label, compact) => {
    const { m, svg } = svgOf(compact, TECHNICALS);
    expect(m.levels.map((l) => l.name)).toEqual(expect.arrayContaining(["50-DMA", "200-DMA"]));
    expect.soft(svg).toContain(`>${TECHNICALS.ma50}<`);
    expect.soft(svg).toContain(`>${TECHNICALS.ma200}<`);
    expect.soft(svg).toContain(">200-DMA<");
  });
});

describe("a crowded level is withheld as a pair, never just the label (#3019)", () => {
  it.each([
    ["desktop", false],
    ["compact", true],
  ])("drops the FARTHER candidate's rule AND both label lines together (%s)", (_label, compact) => {
    const { m, svg } = svgOf(compact);
    // The model still computes both — this asserts the render, not the model.
    expect(m.levels.map((l) => l.name)).toContain("200-DMA");

    // The 50-DMA is nearer the last close than the 200-DMA, so the higher-priority candidate survives.
    const last = Number(TECHNICALS_SERIES.at(-1).close);
    expect(Math.abs(last - Number(CROWDED.ma50))).toBeLessThan(Math.abs(last - Number(CROWDED.ma200)));
    expect.soft(svg).toContain("50-DMA");
    expect.soft(svg).toContain(CROWDED.ma50);
    // The farther one is gone entirely: no rule, no name, no value — never a bare rule (§4b).
    expect.soft(svg).not.toContain("200-DMA");
    expect.soft(svg).not.toContain(CROWDED.ma200);
  });

  it("still draws every level once the crowding is resolved by wider spacing", () => {
    // Negative case: candidates spread widely enough across the y-axis (68/14/114.5, gaps of 46+)
    // that nothing should be withheld. Regression guard against a threshold set too generously.
    const closes = Array.from({ length: 90 }, (_unused, i) => 100 + (i * 100) / 89); // 100..200
    const series = closes.map((c, i) => ({ date: TECHNICALS_SERIES[i].date, close: c.toFixed(2) }));
    const technicals = { ma50: "180.00", ma200: "120.00", range52w: { high: "250.00", low: "10.00" } };
    const m = priceLineChartModel({ series, technicals, compact: false });
    expect(m.levels).toHaveLength(3); // the 52-week low breaches the floor and is skipped by the model
    const svg = technicalsPriceSvgBody(m, { compact: false });
    for (const level of m.levels) {
      expect.soft(svg).toContain(level.name);
      expect.soft(svg).toContain(level.value);
    }
  });
});

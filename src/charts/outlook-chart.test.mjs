/**
 * The projection path chart's scale math — ported alongside `outlook-chart.mjs` from `twiceover-app`
 * `apps/web/src/read/outlook-chart.test.ts` (origin/main 5d72e2c9), stock-analyst-platform#2987.
 *
 * **This suite IS the port's drift guard.** The module beside it is a hand-translation of TypeScript
 * into this repo's `.mjs`, so the risk that matters is not a design mistake but a transcription slip.
 * Keeping the upstream's own known-good expectations means a slipped constant, an inverted axis or a
 * dropped chain-break fails here instead of shipping a chart that merely looks plausible.
 *
 * The honesty claim itself is arithmetic: the axis is linear by elapsed calendar days, so the near
 * horizon reads as near. A compressed or evenly-spaced axis presented as proportional is a forbidden
 * state, and a proportion is proven by measuring it — not by looking at a rendered picture.
 */
import { describe, expect, it } from "vitest";
import { projectionChartModel } from "./outlook-chart.mjs";
import READ from "../data/home-read.json" with { type: "json" };
import { HERO_OUTLOOK, OUTLOOK_HISTORY, SPOT as READ_SPOT, TECHNICALS_SERIES } from "./site-fixture.mjs";

const ASOF = "2026-08-28T19:45:00Z";
const SPOT = 147.2;
const HEALTHY = [
  { horizon: "near", price: 156 },
  { horizon: "mid", price: 168 },
  { horizon: "far", price: 180 },
];

function model(horizons = HEALTHY, compact = false, spot = SPOT) {
  return projectionChartModel({ spot, asOf: ASOF, horizons, compact });
}

describe("projectionChartModel — the time axis is proportional", () => {
  it("places each horizon by real calendar distance, so NEAR sits near the origin", () => {
    const m = model();
    const [near, mid, far] = [m.pointFor("near"), m.pointFor("mid"), m.pointFor("far")];
    const span = far.x - m.origin.x;

    // The whole ruling, as a measurement: 14/182 of the way along, not 1/3.
    expect.soft((near.x - m.origin.x) / span).toBeCloseTo(14 / 182, 4);
    expect.soft((mid.x - m.origin.x) / span).toBeCloseTo(91 / 182, 4);
    expect.soft((near.x - m.origin.x) / span).toBeLessThan(0.1);
  });

  it("insets the points into a 0.06–0.94 band so an end label cannot overhang the viewBox", () => {
    const m = model();
    expect.soft(m.origin.x).toBeGreaterThan(m.padLeft);
    expect.soft(m.pointFor("far").x).toBeLessThan(m.width - m.padRight);
  });

  it("inverts the value axis — a higher price sits higher on screen (smaller y)", () => {
    const m = model();
    expect.soft(m.pointFor("far").y).toBeLessThan(m.pointFor("near").y);
    expect.soft(m.pointFor("near").y).toBeLessThan(m.origin.y);
  });
});

describe("projectionChartModel — degraded horizons", () => {
  it("drops a degraded horizon point but keeps the axis span, so the survivors do not re-space", () => {
    const full = model();
    const degraded = model([
      { horizon: "near", price: 156 },
      { horizon: "mid", price: null },
      { horizon: "far", price: 180 },
    ]);
    expect.soft(degraded.pointFor("mid")).toBeUndefined();
    // NEAR must not slide because MID went dark — the axis is calendar time, not the surviving set.
    expect.soft(degraded.pointFor("near").x).toBeCloseTo(full.pointFor("near").x, 6);
    expect.soft(degraded.pointFor("far").x).toBeCloseTo(full.pointFor("far").x, 6);
  });

  it("never draws a segment into or out of a degraded horizon", () => {
    const m = model([
      { horizon: "near", price: 156 },
      { horizon: "mid", price: null },
      { horizon: "far", price: 180 },
    ]);
    // origin→near only: near→mid and mid→far both touch the dark horizon.
    expect.soft(m.segments).toHaveLength(1);
    expect.soft(m.segments[0].from.key).toBe("origin");
    expect.soft(m.segments[0].to.key).toBe("near");
  });

  it("leaves a horizon MISSING from the input out of the drawing: no mark, and the line joins its neighbours", () => {
    const full = model([
      { horizon: "near", price: 156 },
      { horizon: "mid", price: 164 },
      { horizon: "far", price: 180 },
    ]);
    // NEAR absent entirely — not `{ horizon: "near", price: null }`, just never in the array (#4746).
    const m = model([
      { horizon: "mid", price: 164 },
      { horizon: "far", price: 180 },
    ]);
    expect.soft(m.pointFor("near")).toBeUndefined();
    expect.soft(m.darkMarks).toEqual([]);
    expect.soft(m.segments.map((sg) => `${sg.from.key}-${sg.to.key}`)).toEqual(["origin-mid", "mid-far"]);
    expect.soft(m.pointFor("mid").x, "a point keeps its place in time").toBeCloseTo(full.pointFor("mid").x, 6);
  });
});

describe("projectionChartModel — value domain scales with the ticker", () => {
  it("keeps every point inside the plot area on a low-priced ticker", () => {
    const m = model(
      [
        { horizon: "near", price: 8.95 },
        { horizon: "mid", price: 9.4 },
        { horizon: "far", price: 11.1 },
      ],
      false,
      9.1,
    );
    for (const p of [m.origin, ...m.points]) {
      expect.soft(p.y).toBeGreaterThanOrEqual(m.padTop);
      expect.soft(p.y).toBeLessThanOrEqual(m.height - m.padBottom);
    }
  });

  it("does not divide by zero when every projection equals spot", () => {
    const m = model([
      { horizon: "near", price: SPOT },
      { horizon: "mid", price: SPOT },
      { horizon: "far", price: SPOT },
    ]);
    for (const p of [m.origin, ...m.points]) expect.soft(Number.isFinite(p.y)).toBe(true);
  });

  it("pads the value domain by 0.18 of the plotted range — not by set-inclusion alone", () => {
    // Asserting only that every point lands inside the plot area is true by construction (`lo`/`hi`
    // are DERIVED from the same plotted min/max), so it stays green even with the ratio at 0. This
    // asserts the padding's proportional MAGNITUDE, computed independently from the formula.
    const m = model(
      [
        { horizon: "near", price: 110 },
        { horizon: "mid", price: 120 },
        { horizon: "far", price: 140 },
      ],
      false,
      100,
    );
    // plotted = [100, 110, 120, 140] → min 100, max 140, range 40.
    // pad = max(40 * 0.18, ((140+100)/2) * 0.01, EPSILON) = max(7.2, 1.2, EPSILON) = 7.2
    // lo = 92.8, hi = 147.2 — desktop plot height = 190 - 22 - 34 = 134.
    const lo = 92.8;
    const hi = 147.2;
    const plotHeight = m.height - m.padTop - m.padBottom;
    const yFor = (v) => m.padTop + plotHeight * (1 - (v - lo) / (hi - lo));

    expect.soft(m.pointFor("far").y).toBeCloseTo(yFor(140), 2);
    expect.soft(m.origin.y).toBeCloseTo(yFor(100), 2);
    // Mutation check on the ratio itself: with DOMAIN_PAD_RATIO at 0 (only the 1% floor surviving),
    // `pad` would fall to 1.2 and `far.y` would land near 25.8, not ~39.7 — nowhere close.
    expect.soft(m.pointFor("far").y).not.toBeCloseTo(25.8, 0);
  });
});

describe("projectionChartModel — the labels", () => {
  it("captions the origin TODAY, dated from the read's own asOf", () => {
    expect.soft(model().origin.axisLabel).toEqual({ tick: "TODAY", sub: "AUG 28" });
  });

  it("moves the origin caption with asOf while the last close stays put", () => {
    // The two dates genuinely differ on a weekend or holiday read — the origin's position is day 0
    // from the read's own `asOf`, while the reference line's PRICE is the prior trading day's close.
    const weekendRead = projectionChartModel({
      spot: SPOT,
      asOf: "2026-08-30T13:00:00Z",
      horizons: HEALTHY,
      compact: false,
    });
    expect.soft(weekendRead.origin.axisLabel).toEqual({ tick: "TODAY", sub: "AUG 30" });
    expect.soft(model().origin.axisLabel.sub).toBe("AUG 28");
    // ...and the reference line names the price ALONE in both, so nothing there can be read as a
    // second, contradictory date.
    expect.soft(weekendRead.spotLine.label).toBe("price $147.20");
    expect.soft(weekendRead.spotLine.label).not.toMatch(/AUG/);
  });

  it("labels every horizon with its window and landing date, and no price", () => {
    const near = model().pointFor("near");
    expect.soft(near.axisLabel).toEqual({ tick: "2 WKS", sub: "SEP 11" });
    expect.soft(JSON.stringify(near.axisLabel)).not.toContain("156");
  });

  it("states the price once, as one fixed string the caller places (v3.69, ADR 0992)", () => {
    // Never "last close" and never state-conditional: once intraday spot ships (#3931) the price of
    // record is not a close, and one fixed word is true in both states.
    expect.soft(model().spotLine.label).toBe("price $147.20");
  });
});

describe("projectionChartModel — compact (phone) geometry", () => {
  it("is its own 300×150 state, never the desktop chart scaled", () => {
    const desktop = model(HEALTHY, false);
    const compact = model(HEALTHY, true);
    expect.soft([desktop.width, desktop.height]).toEqual([620, 190]);
    expect.soft([compact.width, compact.height]).toEqual([300, 150]);
    // A uniform scale would preserve the aspect ratio; these two deliberately do not, which is why
    // the compact state re-spaces rather than transforming the desktop one.
    expect.soft(compact.width / compact.height).not.toBeCloseTo(desktop.width / desktop.height, 2);
  });

  it("insets the plot by 12 at BOTH breakpoints — the compact widening is retired", () => {
    // Asserted as a flat value rather than deleted, because "12 everywhere" is a ruling in its own
    // right: a later reader must not restore the 16 as an obvious fix.
    expect.soft(model(HEALTHY, false).padLeft).toBe(12);
    expect.soft(model(HEALTHY, true).padLeft).toBe(12);
    expect.soft(model(HEALTHY, true).padRight).toBe(model(HEALTHY, false).padRight);
    expect.soft(model(HEALTHY, true).padTop).toBe(model(HEALTHY, false).padTop);
    expect.soft(model(HEALTHY, true).padBottom).toBe(model(HEALTHY, false).padBottom);
  });

  it("leaves the origin half its own label width clear of the compact plot edge", () => {
    const m = model(HEALTHY, true);
    // origin.x = 12 + (300 - 12 - 12) * 0.06 = 28.56 — centering the TODAY caption needs only half
    // the label clear here, where right-aligning needed all of it.
    expect.soft(m.origin.x).toBeCloseTo(12 + (300 - 24) * 0.06, 6);
    expect.soft(m.origin.x).toBeGreaterThan(m.padLeft);
  });
});


const DAY = 86_400_000;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const READ_DAY = HERO_OUTLOOK.asOf.slice(0, 10);

describe("a horizon that names the date it ends on sits at that date's real distance", () => {
  const m = projectionChartModel({ ...HERO_OUTLOOK, compact: false });
  const ends = Object.fromEntries(HERO_OUTLOOK.horizons.map((h) => [h.horizon, daysBetween(READ_DAY, h.ends)]));

  it("spaces NEAR, MID and FAR by the days to their own end dates", () => {
    const span = m.pointFor("far").x - m.origin.x;
    expect.soft((m.pointFor("near").x - m.origin.x) / span).toBeCloseTo(ends.near / ends.far, 6);
    expect.soft((m.pointFor("mid").x - m.origin.x) / span).toBeCloseTo(ends.mid / ends.far, 6);
  });

  it("labels each point with the date its horizon ends, not the app's standard 14 / 91 / 182 days", () => {
    for (const h of HERO_OUTLOOK.horizons) {
      const [, mo, d] = h.ends.split("-");
      const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      expect.soft(m.pointFor(h.horizon).axisLabel.sub).toBe(`${MON[Number(mo) - 1]} ${Number(d)}`);
    }
  });

  it("leaves a horizon with no end date at the standard distance", () => {
    const plain = projectionChartModel({ spot: 100, asOf: HERO_OUTLOOK.asOf, horizons: [{ horizon: "near", price: 101 }, { horizon: "far", price: 103 }], compact: false });
    const span = plain.pointFor("far").x - plain.origin.x;
    expect.soft((plain.pointFor("near").x - plain.origin.x) / span).toBeCloseTo(14 / 182, 6);
  });
});

describe("the site's hero fixture is not a straight climb", () => {
  // The 2026-08-31 shape decision (#2987, founder-decided): a clean up-and-to-the-right hero line
  // reads as a promise on a page whose claim is "Depth, never a verdict". It holds for a real read
  // too, and is kept by choosing the stock, never by editing a figure. So the shape is asserted on
  // the geometry: the three projected prices must not rise monotonically from the price of record.
  const m = projectionChartModel({ ...HERO_OUTLOOK, compact: false });
  const prices = HERO_OUTLOOK.horizons.map((h) => h.price);

  it("does not climb at every step from the origin through NEAR, MID and FAR", () => {
    // Screen y is inverted: rising in price means a SMALLER y.
    const ys = [m.origin.y, m.pointFor("near").y, m.pointFor("mid").y, m.pointFor("far").y];
    const climbs = ys.slice(1).every((y, i) => y < ys[i]);
    expect(climbs).toBe(false);
    // And it turns: at least one leg falls and at least one rises.
    const legs = ys.slice(1).map((y, i) => y - ys[i]);
    expect.soft(legs.some((v) => v > 0)).toBe(true);
    expect.soft(legs.some((v) => v < 0)).toBe(true);
  });

  it("reads its prices from the file", () => {
    expect.soft(prices).toEqual(READ.outlook.horizons.map((h) => h.price));
    expect.soft(HERO_OUTLOOK.spot).toBe(Number(READ.price.value));
  });

  it("states the price as the caption figure the hero renders above the plot", () => {
    expect.soft(m.spotLine.label).toBe(`price $${Number(READ.price.value).toFixed(2)}`);
  });
});

describe("projectionChartModel — recent price history (#3959, read-components-outlook.md v3.68)", () => {
  // The site's history is the fixture's own Technicals series, last 21 sessions (site-prelaunch.md
  // v2.44), ending on the close the Outlook opens from: the read is a day after it.
  const withHistory = (compact = false) =>
    projectionChartModel({ ...HERO_OUTLOOK, history: OUTLOOK_HISTORY, compact });
  const farDays = daysBetween(READ_DAY, HERO_OUTLOOK.horizons.find((h) => h.horizon === "far").ends);
  const nearDays = daysBetween(READ_DAY, HERO_OUTLOOK.horizons.find((h) => h.horizon === "near").ends);
  const firstGap = daysBetween(OUTLOOK_HISTORY[0].date, READ_DAY);
  const total = farDays + firstGap;

  it("draws the fixture's own last 21 Technicals sessions, never a second series", () => {
    expect.soft(OUTLOOK_HISTORY).toEqual(TECHNICALS_SERIES.slice(-21));
    expect.soft(OUTLOOK_HISTORY.at(-1).date).toBe(READ.price.close);
    expect.soft(OUTLOOK_HISTORY.at(-1).close).toBe(String(READ.technicals.line.at(-1)[1]));
  });

  it("plots each close at its own date on the same proportional axis the horizons use", () => {
    const m = withHistory();
    const pts = m.history.points;
    const band = m.pointFor("far").x - pts[0].x;
    // Axis = first session → FAR: true elapsed calendar time end to end.
    expect.soft(pts).toHaveLength(21);
    expect.soft(pts[0].x).toBeCloseTo(m.padLeft + (m.width - m.padLeft - m.padRight) * 0.06, 6);
    expect.soft((m.origin.x - pts[0].x) / band).toBeCloseTo(firstGap / total, 6);
    expect.soft((m.pointFor("near").x - m.origin.x) / band).toBeCloseTo(nearDays / total, 6);
    // The last close sits as far short of TODAY as the calendar says.
    expect.soft((m.origin.x - pts.at(-1).x) / band).toBeCloseTo(daysBetween(OUTLOOK_HISTORY.at(-1).date, READ_DAY) / total, 6);
    // By date, not by index: a weekend gap is three days wide, a weekday step one.
    const i = OUTLOOK_HISTORY.findIndex((s, k) => k > 1 && daysBetween(OUTLOOK_HISTORY[k - 1].date, s.date) === 3);
    expect.soft(i).toBeGreaterThan(1);
    expect.soft(pts[i].x - pts[i - 1].x).toBeCloseTo(3 * (pts[i - 1].x - pts[i - 2].x), 6);
  });

  it("widens the value domain to hold the history, so a close above every projection stays inside the plot", () => {
    // One close lifted well above spot and all three horizons must still sit inside the plot.
    const high = String(Math.round(Math.max(...OUTLOOK_HISTORY.map((s) => Number(s.close)), READ_SPOT) * 1.2));
    const spiked = OUTLOOK_HISTORY.map((s, k) => (k === 3 ? { ...s, close: high } : s));
    const m = projectionChartModel({ ...HERO_OUTLOOK, history: spiked, compact: false });
    const top = Math.min(...m.history.points.map((p) => p.y));
    expect.soft(top).toBeGreaterThan(m.padTop);
    // The domain moved to take it: the lowest projection sits lower on screen than without history.
    const plain = projectionChartModel({ ...HERO_OUTLOOK, compact: false });
    expect.soft(m.pointFor("far").y).toBeGreaterThan(plain.pointFor("far").y);
  });

  it("joins the last close to the origin with a connector, which carries any gap between the two prices", () => {
    const m = withHistory();
    expect.soft(m.history.connector.from).toEqual(m.history.points.at(-1));
    expect.soft(m.history.connector.to).toEqual({ x: m.origin.x, y: m.origin.y });
  });

  it("never splices the price of record into the closes — the connector carries the gap", () => {
    // A price of record that differs from the last daily close (intraday spot, #3931).
    const lastClose = Number(OUTLOOK_HISTORY.at(-1).close);
    const m = projectionChartModel({ ...HERO_OUTLOOK, spot: lastClose + 3, history: OUTLOOK_HISTORY, compact: false });
    expect.soft(m.history.points).toHaveLength(21);
    expect.soft(m.history.points.at(-1).y).not.toBeCloseTo(m.origin.y, 1);
    expect.soft(m.history.connector.to.y).toBeCloseTo(m.origin.y, 6);
    expect.soft(m.history.points.at(-1).y).toBeGreaterThan(m.origin.y); // the close sits below the spot
  });

  it("dates the history's first session once, and states no figure for it", () => {
    const m = withHistory();
    const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const [, mo, d] = OUTLOOK_HISTORY[0].date.split("-");
    expect.soft(m.history.startLabel).toEqual({ x: m.history.points[0].x, text: `${MON[Number(mo) - 1]} ${Number(d)}` });
    expect.soft(Object.keys(m.history).sort()).toEqual(["connector", "points", "startLabel"]);
  });

  it("draws exactly as before when the Technicals series is missing — absent, not broken", () => {
    const plain = projectionChartModel({ ...HERO_OUTLOOK, compact: false });
    for (const history of [undefined, null, []]) {
      const m = projectionChartModel({ ...HERO_OUTLOOK, history, compact: false });
      expect.soft(m.history, String(history)).toBeNull();
      expect.soft(m.origin, String(history)).toEqual(plain.origin);
      expect.soft(m.points, String(history)).toEqual(plain.points);
      expect.soft(m.spotLine, String(history)).toEqual(plain.spotLine);
    }
  });

  it("keeps the compact state's own geometry with history drawn", () => {
    const m = withHistory(true);
    expect.soft(m.history.points[0].x).toBeCloseTo(12 + (300 - 24) * 0.06, 6);
    expect.soft(m.pointFor("far").x).toBeCloseTo(12 + (300 - 24) * 0.94, 6);
  });
});

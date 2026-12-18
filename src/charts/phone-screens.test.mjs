// The phones' figures are the fixture's, derived, never typed (CLAUDE.md Correctness): each is
// checked against the same objects the hero deck and the Position card are drawn from.
import { describe, expect, it } from "vitest";
import READ from "../data/home-read.json" with { type: "json" };
import { analysisScreen, positionScreen } from "./phone-screens.mjs";
import { HORIZON_CARDS, OPTION_TARGET_PCT, SPOT, SPREAD, SPREAD_ROW, signedMoney, signedPct, spreadPnlAt } from "./site-fixture.mjs";

describe("the position phone", () => {
  const p = positionScreen();

  it("shows the spread's P&L, its share of the debit and the facts at expiry", () => {
    expect.soft(p.title).toBe(`${READ.ticker} Bull call spread`);
    expect.soft(p.legs).toBe(`${SPREAD.contracts} contracts · ${SPREAD.lowerStrike}/${SPREAD.upperStrike} calls · ${SPREAD.expiry}`);
    expect.soft(p.pnl).toBe(signedMoney(SPREAD_ROW.pnl));
    expect.soft(p.pnlOfDebit).toBe(`${signedPct(SPREAD_ROW.pct)} of the ${signedMoney(SPREAD.netDebit).slice(1)} debit`);
    expect.soft(p.facts).toBe(
      `Breakeven $${SPREAD.breakeven.toFixed(2)} · Max loss ${signedMoney(spreadPnlAt(SPREAD.lowerStrike))} · Max gain ${signedMoney(spreadPnlAt(SPREAD.upperStrike))}`,
    );
    expect.soft(p.facts).toBe("Breakeven $322.30 · Max loss −$2,460 · Max gain +$3,540");
  });

  it("fills the target meter by the P&L's share of the 60% target", () => {
    expect.soft(p.rule.text).toBe(`Option target ${OPTION_TARGET_PCT}% · approaching`);
    expect.soft(p.meterPct).toBe(Number(((SPREAD_ROW.pct / OPTION_TARGET_PCT) * 100).toFixed(1)));
    expect.soft(p.meterNow).toBe(`${SPREAD_ROW.pct.toFixed(1)}%`);
    expect.soft(p.meterTarget).toBe(`your ${OPTION_TARGET_PCT}%`);
  });

  it("draws the payoff flat at max loss below the lower strike, rising to max gain at the upper, with today's price on it", () => {
    const pts = p.payoff.split(" ").map((xy) => xy.split(",").map(Number));
    expect.soft(pts).toHaveLength(4);
    expect.soft(pts[0][1]).toBe(pts[1][1]);
    expect.soft(pts[2][1]).toBe(pts[3][1]);
    expect.soft(pts[0][1]).toBeGreaterThan(p.zeroY);
    expect.soft(pts[3][1]).toBeLessThan(p.zeroY);
    expect.soft(p.spot.x).toBeGreaterThan(pts[1][0]);
    expect.soft(p.spot.x).toBeLessThan(pts[2][0]);
    expect.soft(p.spot.y).toBeLessThan(p.zeroY);
  });
});

// Geometry, so a scale edit that throws a point off the plot fails here rather than on screen.
const inside = (points, w, h) => points.every(([x, y]) => x >= 0 && x <= w && y >= 0 && y <= h);
const parse = (s) => s.split(" ").map((xy) => xy.split(",").map(Number));

describe("the phone plots' geometry", () => {
  it("keeps the payoff, with its extremes at the same distance from $0 scaled to the larger, inside its 256×86 plot", () => {
    const p = positionScreen();
    const pts = parse(p.payoff);
    expect.soft(inside([...pts, [p.spot.x, p.spot.y]], 256, 86)).toBe(true);
    // The larger extreme sits 35 units from the $0 line, the other in proportion.
    const gain = spreadPnlAt(SPREAD.upperStrike);
    const loss = spreadPnlAt(SPREAD.lowerStrike);
    const big = Math.max(gain, -loss);
    expect.soft(Math.abs(pts[3][1] - p.zeroY)).toBeCloseTo((35 * gain) / big, 0);
    expect.soft(Math.abs(pts[0][1] - p.zeroY)).toBeCloseTo((35 * -loss) / big, 0);
    // The strikes sit at x 66 and 190.
    expect.soft([pts[1][0], pts[2][0]]).toEqual([66, 190]);
  });

  it("keeps every point of the history and the projection inside the 256×118 plot", () => {
    const a = analysisScreen();
    expect.soft(inside([...parse(a.history), ...parse(a.projection)], 256, 118)).toBe(true);
    expect.soft(a.projection.split(" ")).toHaveLength(4); // today, then the three horizons
  });
});

describe("the analysis phone", () => {
  const a = analysisScreen();

  it("states the price and the analysis stamp", () => {
    expect.soft(a.ticker).toBe(READ.ticker);
    expect.soft(a.name).toBe(READ.company);
    expect.soft(a.price).toBe(`$${SPOT.toFixed(2)}`);
    expect.soft(a.stamp).toBe(`Analysis · Dec 18, ${READ.readTimeET}`);
  });

  it("shows the three projected prices in the product's horizon order, each with the date its horizon ends", () => {
    expect.soft(a.horizons).toEqual(
      READ.outlook.horizons.map((h, i) => ({ label: HORIZON_CARDS[i].label, price: `$${h.price}` })),
    );
    expect.soft(a.horizons.map((h) => h.label.split(" ")[0])).toEqual(["NEAR", "MID", "FAR"]);
  });

  it("draws the projection from today in the file's order, from the last close", () => {
    const [near, mid, far] = a.projected;
    const [pn, pm, pf] = READ.outlook.horizons.map((h) => h.price);
    // A higher price sits higher on screen (smaller y).
    expect.soft(Math.sign(a.today.y - near.y)).toBe(Math.sign(pn - SPOT));
    expect.soft(Math.sign(near.y - mid.y)).toBe(Math.sign(pm - pn));
    expect.soft(Math.sign(mid.y - far.y)).toBe(Math.sign(pf - pm));
    // The history ends on the last close (whole dollars), today on the price of record: under a pixel apart.
    const [hx, hy] = a.history.split(" ").at(-1).split(",").map(Number);
    expect.soft(hx).toBe(a.today.x);
    expect.soft(Math.abs(hy - a.today.y)).toBeLessThan(1);
  });
});

describe("the analysis phone's Technicals card", () => {
  it("draws every close of the read's series, inside its 256×48 plot", () => {
    const pts = parse(analysisScreen().technicals);
    expect.soft(pts).toHaveLength(READ.technicals.line.length);
    expect.soft(inside(pts, 256, 48)).toBe(true);
    expect.soft(pts.at(-1)[0]).toBe(244);
  });
});

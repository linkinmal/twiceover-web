// The phones' figures are the fixture's, derived, never typed (CLAUDE.md Correctness): each is
// checked against the same objects the hero deck and the Position card are drawn from.
import { describe, expect, it } from "vitest";
import READ from "../data/home-read.json" with { type: "json" };
import { analysisScreen, positionScreen } from "./phone-screens.mjs";
import { OPTION_TARGET_PCT, READ_DAY_WORDS, SPOT, SPREAD, SPREAD_ROW, signedMoney, signedPct, spreadPnlAt } from "./site-fixture.mjs";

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
});

describe("the analysis phone", () => {
  const a = analysisScreen();

  it("states the price and the analysis stamp", () => {
    expect.soft(a.ticker).toBe(READ.ticker);
    expect.soft(a.name).toBe(READ.company);
    expect.soft(a.price).toBe(`$${SPOT.toFixed(2)}`);
    expect.soft(a.stamp).toBe(`Analysis · ${READ_DAY_WORDS}, ${READ.readTimeET}`);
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

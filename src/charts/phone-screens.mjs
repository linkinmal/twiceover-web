// The three app screens the site's neutral phone shows (app-launch-surfaces.md §1–§3, Phone board):
// Your Portfolio, one position, an analysis. Every figure comes out of `site-fixture.mjs`, the same book
// and the same AAPL read the hero deck draws, so a phone cannot disagree with it.
// Geometry is computed here, not traced from the board's sketch, so the points move with the numbers;
// each plot's scale is fixed, and phone-screens.test.mjs fails a point that falls outside its plot.
import {
  AS_OF,
  AS_OF_CLOCK,
  COMPANY_NAME,
  OPTION_TARGET_PCT,
  SPOT,
  SPREAD,
  SPREAD_ROW,
  TECHNICALS_SERIES,
  TICKER,
  money,
  signedMoney,
  signedPct,
  spreadPnlAt,
} from "./site-fixture.mjs";

const round = (v) => Number(v.toFixed(1));

/** `Aug 31`, the analysis stamp's date, from the fixture's own as-of instant: the ET date, so it agrees with the ET clock. */
function stampDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

/** One position: the spread against its option target, with its payoff at expiry. */
export function positionScreen() {
  const row = SPREAD_ROW;
  const maxLoss = spreadPnlAt(SPREAD.lowerStrike);
  const maxGain = spreadPnlAt(SPREAD.upperStrike);
  // The payoff in a 256×86 plot: the strikes at x 66 and 190, $0 on y 50, the larger of the two
  // extremes 35 units from it, so the line stays inside the plot whatever the structure's size.
  const unitsPerDollar = 35 / Math.max(maxGain, -maxLoss);
  const x = (price) => round(66 + ((price - SPREAD.lowerStrike) * 124) / (SPREAD.upperStrike - SPREAD.lowerStrike));
  const y = (pnl) => round(50 - pnl * unitsPerDollar);
  const [x0, x1] = [8, 248];
  const priceAt = (px) => SPREAD.lowerStrike + ((px - 66) * (SPREAD.upperStrike - SPREAD.lowerStrike)) / 124;
  const payoff = [x0, x(SPREAD.lowerStrike), x(SPREAD.upperStrike), x1]
    .map((px) => `${px},${y(spreadPnlAt(priceAt(px)))}`)
    .join(" ");
  return {
    title: `${row.ticker} ${row.structure}`,
    legs: `${SPREAD.contracts} contracts · ${SPREAD.lowerStrike}/${SPREAD.upperStrike} calls · ${SPREAD.expiry}`,
    pnl: signedMoney(row.pnl),
    pnlOfDebit: `${signedPct(row.pct)} of the ${signedMoney(SPREAD.netDebit).slice(1)} debit`,
    rule: row.rule,
    meterPct: round((row.pct / OPTION_TARGET_PCT) * 100),
    meterNow: `${row.pct.toFixed(1)}%`,
    meterTarget: `your ${OPTION_TARGET_PCT}%`,
    payoff,
    zeroY: y(0),
    spot: { x: x(SPOT), y: y(spreadPnlAt(SPOT)) },
    facts: `Breakeven ${money(SPREAD.breakeven)} · Max loss ${signedMoney(maxLoss)} · Max gain ${signedMoney(maxGain)}`,
  };
}

/** What stands around the analysis picture on the phone: the masthead's lines and the Technicals card's plot. */
export function analysisScreen() {
  return {
    ticker: TICKER,
    name: COMPANY_NAME,
    price: money(SPOT),
    stamp: `Analysis · ${stampDate(AS_OF)}, ${AS_OF_CLOCK}`,
    // The Technicals card's own line: every close of the read's series across a 232×40 plot (x 12–244, y 4–44).
    technicals: technicalsLine(),
  };
}

/** The 90 closes as polyline points on the 256×48 Technicals card plot. */
function technicalsLine() {
  const closes = TECHNICALS_SERIES.map((s) => Number(s.close));
  const lo = Math.min(...closes);
  const hi = Math.max(...closes);
  return closes
    .map((c, i) => `${round(12 + (i * 232) / (closes.length - 1))},${round(44 - ((c - lo) * 40) / (hi - lo))}`)
    .join(" ");
}

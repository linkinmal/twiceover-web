// The three app screens the site's neutral phone shows (app-launch-surfaces.md §1–§3, Phone board):
// Your Portfolio, one position, an analysis. Every figure comes out of `site-fixture.mjs`, the same book
// and the same AAPL read the hero deck draws, so a phone cannot disagree with it.
// Geometry is computed here, not traced from the board's sketch, so the points move with the numbers;
// each plot's scale is fixed, and phone-screens.test.mjs fails a point that falls outside its plot.
import {
  AS_OF,
  AS_OF_CLOCK,
  COMPANY_NAME,
  EXAMPLE,
  horizonCards,
  OPTION_TARGET_PCT,
  OUTLOOK_HISTORY,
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

/** An analysis: the stock's price line into the read, then each projected price still on the page. */
export function analysisScreen(example = EXAMPLE) {
  // A 256×118 plot: the price range of the closes and projections, with a tenth of it spare each side,
  // onto y 94–12; the last 21 sessions across x 8–146, near, mid and far at x 176, 212 and 246.
  const prices = [SPOT, ...OUTLOOK_HISTORY.map((s) => Number(s.close)), ...example.horizons.map((h) => h.price)];
  const spare = (Math.max(...prices) - Math.min(...prices)) / 10;
  const lo = Math.min(...prices) - spare;
  const hi = Math.max(...prices) + spare;
  const y = (price) => round(94 - ((price - lo) * 82) / (hi - lo));
  const history = OUTLOOK_HISTORY.map((s, i) => `${round(8 + (i * 138) / (OUTLOOK_HISTORY.length - 1))},${y(Number(s.close))}`);
  const today = { x: 146, y: y(SPOT) };
  const horizonX = { near: 176, mid: 212, far: 246 };
  const projected = example.horizons.map((h) => ({ x: horizonX[h.horizon], y: y(h.price) }));
  return {
    ticker: TICKER,
    name: COMPANY_NAME,
    price: money(SPOT),
    stamp: `Analysis · ${stampDate(AS_OF)}, ${AS_OF_CLOCK}`,
    history: history.join(" "),
    // The Technicals card's own line: every close of the read's series across a 232×40 plot (x 12–244, y 4–44).
    technicals: technicalsLine(),
    today,
    // The start's mark on the plot. Once a projection has left the example, the read's day is no longer today.
    day: example.dated ? stampDate(AS_OF).toUpperCase() : "TODAY",
    projection: [today, ...projected].map((p) => `${p.x},${p.y}`).join(" "),
    projected,
    horizons: horizonCards(example.horizons).map((card) => ({
      label: card.label,
      price: `$${example.horizons.find((h) => h.horizon === card.key).price}`,
    })),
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

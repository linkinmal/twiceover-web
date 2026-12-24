/**
 * The page's ONE canonical fixture: one real TwiceOver analysis, AAPL as it read on Dec 18, 2026,
 * captured from the app and trimmed to what twiceover.io prints (`src/data/home-read.json`; Security's
 * ruling on stock-analyst-platform#3046). Every analysis figure and date on the home page is read or
 * derived from that file here, never retyped. Nothing on this site fetches a quote: the read is a
 * dated snapshot, and the page says when it was taken. Each of its projections leaves the page before its
 * date arrives, on the build's own day (`example.mjs`, stock-analyst-platform#4746).
 *
 * What stays invented is the trader's book (`PORTFOLIO`, `SPREAD`): a trader's positions are never a
 * real person's. They are moved to the read's ticker and derived from it.
 *
 * Massive-computed figures (the #4050 withdrawal list; search for `MASSIVE:` to find every use):
 * the options cone, skew and its spark, put/call volume, term shape, the implied move "through the
 * expiry", the earnings history's implied moves, and the large-trades session totals.
 *
 * Single source on purpose: anything that states one of these figures imports it from here.
 */
import READ from "../data/home-read.json" with { type: "json" };
import { buildDay, leavesOn, shownOn, spreadExpiry } from "./example.mjs";
import { axisTick } from "./outlook-chart.mjs";

export { READ };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;
/** `2027-01-05` → `Jan 5`. */
export const shortDate = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
/** `2027-01-05` → `Jan 5, 2027`. */
export const longDate = (iso) => `${shortDate(iso)}, ${iso.slice(0, 4)}`;
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** The ticker and the company's name, as the app's analysis header shows them. */
export const TICKER = READ.ticker;
export const COMPANY_NAME = READ.company;

/** The read's own instant, and the same instant in the exchange's clock. */
export const AS_OF = READ.readAsOf;
export const AS_OF_CLOCK = READ.readTimeET;
/** The read's day in Eastern time (`2026-12-18`) and how the caption words it (`Dec 18`). */
export const READ_DAY = new Date(AS_OF).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
export const READ_DAY_WORDS = shortDate(READ_DAY);

/** The analysis card's title: which stock. */
export const ANALYSIS_TITLE = `${TICKER} analysis`;

/** The price of record: the last close before the read. */
export const SPOT = Number(READ.price.value);
export const CLOSE_DAY = shortDate(READ.price.close);
export const LAST_CLOSE_DATE = CLOSE_DAY.toUpperCase();

/** The four sources the page names, and the FRED notice, verbatim with the ® (FRED API terms;
 *  macro-board-display-rights.md §8(b)(4)). */
export const SOURCES_LINE = `Prices: ${READ.sources.prices} · Options: ${READ.sources.options} · Filings: ${READ.sources.filings} · Macro: ${READ.sources.macro}`;
export const FRED_NOTICE = "This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis";
export const MACRO_SOURCE_LINES = READ.macro.sourceLines;

/** MASSIVE: the options cone. `landing` is the date each Outlook horizon ends on; `pct` the move options
 *  price in to it (±). */
const coneHorizon = (h) => ({ key: h.horizon, pct: h.pct, landing: h.ends, tick: axisTick(h.horizon) });

/**
 * The example as a build on `day` shows it. While every projection is ahead, it is the read as it stood. Once
 * one has left (`dated`), the page calls itself an example, marks its start with a date where it said TODAY,
 * and draws the starting price in the place the projection left.
 */
export function exampleOn(day) {
  const { horizons, cone, gone } = shownOn(READ, day);
  const dated = gone.length > 0;
  return {
    dated,
    horizons: horizons.map((h) => ({ horizon: h.horizon, price: h.price, ends: h.ends })),
    cone: cone.map(coneHorizon),
    stamp: dated ? `Example, ${READ_DAY_WORDS}` : `${READ_DAY_WORDS}, ${AS_OF_CLOCK}`,
    // The caption both the band and the hero deck carry. It names the plan: the read is a Premium one, and the
    // sentence beside it lists what a free one weighs. Growth's words (#4746); a no-break space holds the date.
    caption: dated
      ? `A real Premium analysis of ${TICKER} from ${READ_DAY_WORDS}. Its first price, $${gone[0].price}, was for ${shortDate(gone[0].ends).replace(" ", "\u00a0")}. A price leaves the drawing when its date arrives.`
      : `A real Premium analysis of ${TICKER}, as it read on ${READ_DAY_WORDS}.`,
    // The site's link preview (`public/`, drawn by `npm run gen:og-cards`). Networks cache by address, so a
    // changed picture needs a new one. Old files stay, so links already shared still resolve.
    shareFile: `og-card-analysis-${READ_DAY}${dated ? (horizons.length ? `-to-${horizons[0].ends}` : "-price-only") : ""}.png`,
  };
}

/** The read's day and each day a projection leaves: the days on which the page's example changes. */
export const EXAMPLE_DAYS = [READ_DAY, ...READ.outlook.horizons.map((h) => leavesOn(h.ends))];

/** What this build shows. The clock is read here and nowhere else. */
export const EXAMPLE = exampleOn(buildDay(process.env));
export const ANALYSIS_STAMP = EXAMPLE.stamp;
export const READ_CAPTION = EXAMPLE.caption;
export const SHARE_CARD_FILE = EXAMPLE.shareFile;

/**
 * The Outlook's horizon projections still on the page, as the read states them, each with the date its
 * horizon ends. The 2026-08-31 shape decision (a clean climb reads as a promise) is kept by choosing the
 * stock, never by editing a figure; `outlook-chart.test.mjs` asserts "not a straight climb".
 */
export const HERO_OUTLOOK = {
  spot: SPOT,
  asOf: AS_OF,
  horizons: EXAMPLE.horizons,
};

/** The horizon cards under the chart: the window label, named by the date it ends. */
export const horizonCards = (horizons) =>
  horizons.map((h) => ({ key: h.horizon, label: `${h.horizon.toUpperCase()} · to ${shortDate(h.ends)}` }));
export const HORIZON_CARDS = horizonCards(HERO_OUTLOOK.horizons);

/** `$328.73`, the form every figure on the page is written in. */
export function money(v) {
  return `$${v.toFixed(2)}`;
}

/** The Outlook band's caption above the plot (`price`, never `last close`: ADR 0992). */
export const PRICE_CAPTION = `price ${money(SPOT)} · ${LAST_CLOSE_DATE}`;

/* ── The trader's book: invented, on the read's ticker ───────────────────────────────────────────── */

/** The $5 strike level nearest `price`. */
const nearestStrike = (price) => Math.round(price / 5) * 5;
const SPREAD_LOWER = nearestStrike(SPOT * 0.95);
const SPREAD_UPPER = nearestStrike(SPOT * 1.03);
const SPREAD_DEBIT_SHARE = 0.41;
const SPREAD_CONTRACTS = 2;
const SPREAD_EXPIRY = spreadExpiry(READ);

/**
 * The page's held position: a 2× bull call spread on the read's ticker, strikes at the $5 levels
 * nearest −5% and +3% of spot, a net debit of 41% of the width, expiring on the third-Friday monthly
 * about three months out. Invented, like every position on this site. Every figure on the payoff
 * falls out of `spreadPnlAt` and these fields.
 */
export const SPREAD = {
  lowerStrike: SPREAD_LOWER,
  upperStrike: SPREAD_UPPER,
  contracts: SPREAD_CONTRACTS,
  /** Per-contract multiplier: 100 shares, the standard US equity option. */
  multiplier: 100,
  /** Debit per spread, in dollars a share (`12.30`). */
  debitPerShare: Number((SPREAD_DEBIT_SHARE * (SPREAD_UPPER - SPREAD_LOWER)).toFixed(2)),
  /** Whole-position debit, in dollars. */
  netDebit: Number((SPREAD_DEBIT_SHARE * (SPREAD_UPPER - SPREAD_LOWER) * 100 * SPREAD_CONTRACTS).toFixed(2)),
  breakeven: Number((SPREAD_LOWER + SPREAD_DEBIT_SHARE * (SPREAD_UPPER - SPREAD_LOWER)).toFixed(2)),
  expiryIso: SPREAD_EXPIRY,
  expiry: shortDate(SPREAD_EXPIRY),
};

/** Whole-position profit/loss at expiry, in dollars, at a given share price. */
export function spreadPnlAt(price) {
  const { lowerStrike, upperStrike, contracts, multiplier, netDebit } = SPREAD;
  const intrinsic = Math.min(Math.max(price - lowerStrike, 0), upperStrike - lowerStrike);
  return intrinsic * multiplier * contracts - netDebit;
}

/** The payoff chart's input, as the ported model takes it. */
export const SPREAD_PAYOFF = {
  kinks: [SPREAD.lowerStrike, SPREAD.upperStrike],
  breakevens: [SPREAD.breakeven],
  sample: spreadPnlAt,
  lastClose: SPOT,
};

/* ── Technicals & levels ─────────────────────────────────────────────────────────────────────────── */

/**
 * The 90-session close series, as the read states it (Tiingo; whole dollars, what a 239px line can
 * show). Real dates, real sessions: holidays are absent because the market was shut.
 */
export const TECHNICALS_SERIES = READ.technicals.line.map(([date, close]) => ({ date, close: String(close) }));

/** The Outlook chart's recent history: the last 21 sessions of the SAME series the Technicals chart
 *  draws. A slice, never a second array. */
export const OUTLOOK_HISTORY = TECHNICALS_SERIES.slice(-21);

/** The figures the `tech` band card prints and the chart's level candidates read: ONE object, so the
 *  chart and the rows beneath it cannot disagree. The averages are the pipeline's own. */
export const TECHNICALS = {
  ma50: READ.technicals.ma50,
  ma200: READ.technicals.ma200,
  range52w: { high: READ.technicals.range52w.high, low: READ.technicals.range52w.low },
  rsi: READ.technicals.rsi,
};

/** `243.42` → `$243`: the 52-week row prints whole dollars (the chart draws the levels at full precision). */
const wholeDollars = (v) => `$${Math.round(Number(v))}`;
export const TECHNICALS_ROWS = [
  { label: "50-DMA", value: money(Number(TECHNICALS.ma50)) },
  { label: "200-DMA", value: money(Number(TECHNICALS.ma200)) },
  { label: "RSI", value: TECHNICALS.rsi },
  {
    label: "52-week range",
    value: `${wholeDollars(TECHNICALS.range52w.low)}–${wholeDollars(TECHNICALS.range52w.high)}`,
  },
];

/* ── Fundamentals ────────────────────────────────────────────────────────────────────────────────── */

export const FUNDAMENTALS = {
  revenue: READ.fundamentals.revenue,
  revenueFiscalYear: READ.fundamentals.revenueFiscalYear,
  eps: Number(READ.fundamentals.eps),
  marketCap: READ.fundamentals.marketCap,
  peTrailing: `${Number(READ.fundamentals.peTrailing).toFixed(1)}×`,
};

/* ── Your Portfolio: invented, ordered by rule state as the product orders it ───────────────────── */

/** The spread's open P/L as a share of its debit: invented, as the book is. The row's P/L is derived
 *  from it and the debit, so the percent and the dollars cannot disagree. */
const SPREAD_OPEN_PCT = 49.4;
export const SPREAD_PNL = Math.round((SPREAD.netDebit * SPREAD_OPEN_PCT) / 100);

/** The spread's option target, the rule its Portfolio row is near (and the app phone's meter). */
export const OPTION_TARGET_PCT = 60;

const PORTFOLIO_ROWS = [
  { ticker: "SPY", structure: "Put debit spread", rule: { state: "reached", text: "Expiry 21 days · reached" }, pnl: -462, pct: -22.0 },
  { ticker: TICKER, structure: "Bull call spread", rule: { state: "approaching", text: `Option target ${OPTION_TARGET_PCT}% · approaching` }, pnl: SPREAD_PNL, pct: Number(((SPREAD_PNL / SPREAD.netDebit) * 100).toFixed(1)) },
  { ticker: "TSLA", structure: "Cash-secured put", rule: { state: "not-met", text: "Option target 60% · not met" }, pnl: 215, pct: 31.4 },
  { ticker: "AMD", structure: "Shares", rule: { state: "not-met", text: "Stock max loss −15% · not met" }, pnl: -806, pct: -6.3 },
];

/** The row the held position is. */
export const SPREAD_ROW = PORTFOLIO_ROWS[1];

export const PORTFOLIO = {
  broker: "Schwab",
  syncedAt: "09:41 ET",
  netLiq: 98340,
  openPnl: PORTFOLIO_ROWS.reduce((sum, r) => sum + r.pnl, 0),
  rows: PORTFOLIO_ROWS,
};

/** The rule-state glyph the product draws: reached ●, approaching ◐, not met ○. */
export const RULE_MARK = { reached: "●", approaching: "◐", "not-met": "○" };

/** `+$612` / `−$462` — a true minus sign, thousands grouped, whole dollars. */
export function signedMoney(v) {
  return `${v < 0 ? "−" : "+"}$${Math.abs(v).toLocaleString("en-US")}`;
}

/** `+49.4%` / `−22.0%`, one decimal, true minus sign. */
export function signedPct(v) {
  return `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}%`;
}

/* ── Hero deck cards 5–8: everything the drawings and the figure rows beneath them state ───────── */

/** The close the cone and the timelines are measured from (the last close; ISO). */
export const DECK_CLOSE_ISO = OUTLOOK_HISTORY[OUTLOOK_HISTORY.length - 1].date;

/**
 * Card 5, Options. MASSIVE: the cone, skew, put/call and term shape are Massive-computed.
 * There is no report marker: the report date is not on this site (Security, #3046).
 */
export const OPTIONS_CARD = {
  at: READ.options.at,
  horizons: EXAMPLE.cone,
  /** `fiveSession` ends in null: no value for Dec 17, drawn as a blank slot, never invented. */
  skew: { word: READ.options.skew.word, volPoints: READ.options.skew.volPoints, fiveSession: READ.options.skew.fiveSession },
  putCallVolume: Number(READ.options.putCallVolume),
  termShape: READ.options.termShape,
};

/** Card 6, Earnings history: the last eight reports, oldest first, position only. MASSIVE: `implied`
 *  is the ± move options priced in; `moved` the signed move that followed. No dates, no beat or miss. */
export const EARNINGS_HISTORY = READ.earningsHistory.reports.map((r) => ({ implied: r.implied, moved: r.moved }));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const EARNINGS_AVERAGES = {
  move: `±${mean(EARNINGS_HISTORY.map((r) => Math.abs(r.moved))).toFixed(1)}%`,
  implied: `±${mean(EARNINGS_HISTORY.map((r) => r.implied)).toFixed(1)}%`,
  movedMore: EARNINGS_HISTORY.filter((r) => Math.abs(r.moved) > r.implied).length,
  count: EARNINGS_HISTORY.length,
};

/** Card 7, Insiders: six months of officer and director trades, $M. `plan` marks a sale under a
 *  10b5-1 plan. Titles only, never a name. */
export const INSIDERS = {
  from: READ.insiders.from,
  to: READ.insiders.to,
  sells: READ.insiders.sells.map((s) => ({ date: s.date, usd: s.usdM, plan: s.plan })),
  buys: READ.insiders.buys.map((b) => ({ date: b.date, usd: b.usdM })),
  sellers: READ.insiders.sellers,
  buyers: READ.insiders.buyers,
};

const titleCase = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** The "By insider" rows: the three largest sellers by title, what each sold, and the share of their
 *  own shares where the filing states it (`pct` is null where it does not). */
export const INSIDER_ROWS = READ.insiders.byInsider.map((r) => ({
  title: titleCase(r.title),
  usd: r.soldUsdM,
  pct: r.sharePct === null ? null : Number(r.sharePct),
}));

const largestSell = INSIDERS.sells.reduce((a, s) => (s.usd > a.usd ? s : a));
const sold = INSIDERS.sells.length;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const INSIDER_FIGURES = {
  net: `−$${Math.abs(READ.insiders.netUsdM).toFixed(1)}M`,
  counts: `${plural(sold, "sell")} · ${plural(INSIDERS.buys.length, "buy")}`,
  underPlan: `${INSIDERS.sells.filter((s) => s.plan).length} of ${sold} sells`,
  largest: { ...largestSell, title: INSIDER_ROWS.find((r) => r.usd === largestSell.usd)?.title ?? null },
  largestDate: shortDate(largestSell.date),
  latestDate: shortDate([...INSIDERS.sells, ...INSIDERS.buys].reduce((a, t) => (t.date > a.date ? t : a)).date),
};
export { plural };

/**
 * Card 8 and the band's macro card: the two rows the page may show, as the read states them (the
 * 10-year yield and inflation; the VIX and S&P 500 rows are not licensed for this site, #3046). Each
 * row is four dated points, oldest first (a year ago, 3 months ago, a month ago, now) and the year's
 * low and high; a point the data does not hold is `null` and is left out, as the product leaves it.
 */
const MACRO_META = {
  "treasury-10y": { name: "10-year Treasury yield", unit: "%", decimals: 2 },
  inflation: { name: "Inflation", unit: "%", decimals: 1 },
};
export const READ_MACRO_BOARD = Object.fromEntries(
  READ.macro.rows.map((r) => [
    r.key,
    { ...MACRO_META[r.key], kind: r.kind, points: r.points.map(([d, v]) => (d === null ? null : [d, v])), range: r.range },
  ]),
);

/**
 * The made-up board the explainer pages' EXMP cards draw through the same tile renderer
 * (`exmp-fixture.mjs`). Not the read's: nothing on the home page uses it.
 */
export const MACRO_BOARD = {
  vix: {
    name: "VIX level", kind: "level", unit: "", decimals: 2,
    points: [["2025-08-28", "15.40"], ["2026-05-29", "18.72"], ["2026-07-29", "16.05"], ["2026-08-28", "14.38"]],
    range: ["12.81", "29.66"],
  },
  sp500: {
    name: "S&P 500 index level", kind: "level", unit: "", decimals: 2,
    points: [["2025-08-28", "5592.18"], ["2026-05-29", "5911.69"], ["2026-07-29", "6389.45"], ["2026-08-28", "6501.86"]],
    range: ["5186.33", "6512.40"],
  },
  "treasury-10y": {
    name: "10-year Treasury yield", kind: "level", unit: "%", decimals: 2,
    points: [["2025-08-28", "3.86"], ["2026-05-29", "4.41"], ["2026-07-29", "4.37"], ["2026-08-28", "4.21"]],
    range: ["3.80", "4.62"],
  },
  inflation: {
    name: "Inflation", kind: "monthly", unit: "%", decimals: 1,
    points: [["2025-07-01", "2.9"], ["2026-04-01", "2.4"], ["2026-06-01", "2.7"], ["2026-07-01", "2.8"]],
    range: ["2.3", "3.0"],
  },
};

/* ── The band's cards ────────────────────────────────────────────────────────────────────────────── */

/**
 * The twelve band cards, as blocks in the vocabulary `AnalysisMini.astro` renders (the same one the
 * explainer's EXMP cards use). There is no News card: its headline is licensed to End Customers only
 * (Security, #3046). Every figure is read from the objects above or the read itself.
 */
const tech = Object.fromEntries(TECHNICALS_ROWS.map((r) => [r.label, r.value]));
const trimWhole = (v) => money(v).replace(/\.00$/, "");
const pctText = (v) => signedPct(Number(v));
const peers = READ.sector.peers;
const dell = peers.rows[0];

export const BAND_CARDS = {
  fundamentals: [
    { kv: [["Revenue", FUNDAMENTALS.revenue], ["EPS", money(FUNDAMENTALS.eps)], ["Mkt cap", FUNDAMENTALS.marketCap]] },
    { row: ["P/E, trailing 12 months", FUNDAMENTALS.peTrailing] },
    { sub: `revenue and EPS for fiscal ${FUNDAMENTALS.revenueFiscalYear}` },
  ],
  // MASSIVE: the implied move through the expiry.
  earnings: [{ row: ["Implied move", READ.earnings.impliedMove] }, { sub: `through the ${READ.earnings.throughExpiry} expiry` }],
  // MASSIVE: the implied moves behind the averages.
  "earnings-history": [{ row: ["Average move", EARNINGS_AVERAGES.move] }, { row: ["Average implied", EARNINGS_AVERAGES.implied] }],
  insiders: [{ row: ["Net selling", INSIDER_FIGURES.net] }, { sub: `${INSIDER_FIGURES.underPlan} under a 10b5-1 plan` }],
  technicals: [
    { chart: "technicals" },
    { kv2: [["50-DMA", tech["50-DMA"]], ["200-DMA", tech["200-DMA"]], ["RSI", tech["RSI"]], ["52-week", tech["52-week range"]]] },
  ],
  // MASSIVE: skew and put/call. No short interest: that vendor's figure is not on this site.
  options: [
    { row: ["Skew", OPTIONS_CARD.skew.word] },
    { sub: `${OPTIONS_CARD.skew.volPoints.toFixed(1)} vol points · options as of ${OPTIONS_CARD.at}` },
  ],
  // MASSIVE: the session totals and the calls/puts share.
  flow: [{ row: ["Total premium", READ.largeTrades.total] }, { sub: READ.largeTrades.totalSub }, { sub: `${READ.largeTrades.callsShare} · ${READ.largeTrades.putsShare}` }],
  sector: [
    { narr: READ.sector.narrative.text },
    { sub: `${READ.sector.narrative.source}, ${shortDate(READ.sector.narrative.published)} · the sector, not the stock` },
  ],
  peers: [
    { chips: [[`P/E ${FUNDAMENTALS.peTrailing.replace("×", "")}`, `vs ${Number(peers.peMedian).toFixed(1)}`], [`3M ${pctText(peers.subjectReturn3m)}`, `vs ${pctText(peers.returnMedian)}`]] },
    { row: [dell.ticker, `P/E ${Number(dell.pe).toFixed(1)} · ${pctText(dell.return3m)}`] },
    { sub: "open table · subject vs peer median" },
  ],
  voices: [
    { ourRead: [shortDate(READ.voices.posted), READ.voices.ourRead] },
  ],
  macro: [{ macroTiles: ["treasury-10y", "inflation"], read: true }, { macroSources: true }],
  outlook: [
    {
      okh: HERO_OUTLOOK.horizons.map((h) => [
        HORIZON_CARDS.find((c) => c.key === h.horizon).label,
        trimWhole(h.price),
      ]),
    },
  ],
};

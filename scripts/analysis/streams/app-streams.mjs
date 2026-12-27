/**
 * The made-up company's analysis, answered by the app's own server code. make.mjs bundles this against a
 * twiceover-app tree and runs it; it prints each case's stream. Only what stands behind the app's data ports is made
 * up: the facts, and the Oracle's answers. Every frame, figure, word, split and date in the streams is the app's work.
 *
 * It calls no vendor and no model: every port here answers from this file.
 */
import { createApp } from "@app/core-api";
import { composeAdmissionStream } from "@app/account-api";
import { InertEarningsAdapter, InertInsidersAdapter, InertLargeTradesAdapter, InertNewsAdapter, InertOptionsAnalyticsAdapter, InertShortInterestAdapter, InertVoicesAdapter, computeMoveProfile, longPricesOf } from "@twiceover/market-data";
import { ReturningStubMacroEventAdapter } from "@twiceover/macro";
import { SingleFlight } from "@twiceover/synthesis";
import { parse } from "@twiceover/util";

/** Monday 4 January 2027, 14:12 in New York: the market is open, and a Free analysis still starts from the last close. */
const NOW = "2027-01-04T19:12:00.000Z";
const LAST_CLOSE = "2026-12-31";
const CLOSE_AT = `${LAST_CLOSE}T21:00:00Z`;

/**
 * The release flags as the server has them, by the PM's and the Engineer's notes on stock-analyst-platform#4727 up to
 * 26 December 2026. Any flag not named here is closed.
 */
const OPEN = new Set(["synthesis.live", "premium-launch.lit", "filing-facts.live", "report-figures-line.live", "net-cash.live", "outlook-asked-twice.live", "outlook-page.live", "five-year-results.live"]);
const STOCK_LINK_COPY_LIVE = true;

// ── Prices ──
const HOLIDAYS = new Set(["01-01", "07-03", "12-25", "11-26", "05-25", "06-19", "09-07", "01-19", "02-16", "04-03"].map((d) => `2026-${d}`));
const tradingDays = (from, to) => {
  const out = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (![0, 6].includes(new Date(t).getUTCDay()) && !HOLIDAYS.has(day)) out.push(day);
  }
  return out;
};
const DAYS = tradingDays("2021-01-04", LAST_CLOSE);
/** Closes that end at `last`, with the market's swings in them: `beta` of the market's and some of its own. */
function closes({ last, beta, drift, own }) {
  const n = DAYS.length;
  const path = DAYS.map((_, i) => {
    const market = Math.sin(i / 23) * 0.05 + Math.sin(i / 7) * 0.012;
    return Math.exp(drift * (i / 252) + beta * market + own * (Math.sin(i / 11 + own * 40) * 0.6 + Math.sin(i / 3.1) * 0.15));
  });
  return path.map((v) => ((v / path[n - 1]) * last).toFixed(4));
}
const PRICES = {
  EXMP: closes({ last: 48.2, beta: 1.2, drift: 0.12, own: 0.07 }),
  PEERA: closes({ last: 112.4, beta: 0.9, drift: 0.08, own: 0.05 }),
  PEERB: closes({ last: 36.15, beta: 1.1, drift: 0.02, own: 0.09 }),
  PEERC: closes({ last: 251.7, beta: 0.7, drift: 0.1, own: 0.04 }),
  SPY: closes({ last: 612.3, beta: 1, drift: 0.09, own: 0 }),
  XLI: closes({ last: 141.9, beta: 0.95, drift: 0.08, own: 0.02 }),
};
const bars = (ticker) =>
  PRICES[ticker].map((close, i) => ({ date: DAYS[i], close, high: (close * 1.012).toFixed(4), low: (close * 0.988).toFixed(4), adjVolume: String(1_200_000 + ((i * 7919) % 400_000)) }));

const missing = (asOf) => ({ ok: false, health: "missing", reason: "not-sourced", source: "made-up", asOf });
const ok = (source, asOf, fact) => ({ ok: true, source, asOf, ...fact });

const quotes = {
  getQuote: async (ticker, asOf) => {
    if (!PRICES[ticker]) return missing(asOf);
    return ok("tiingo", CLOSE_AT, { quote: { ticker, price: Number(PRICES[ticker].at(-1)).toFixed(2), previousClose: Number(PRICES[ticker].at(-2)).toFixed(2), priceAt: { kind: "close", date: LAST_CLOSE } } });
  },
  getPriceHistory: async (ticker, asOf) => (PRICES[ticker] ? ok("tiingo", CLOSE_AT, { history: { ticker, bars: bars(ticker) } }) : missing(asOf)),
  getTechnicals: async (ticker, asOf) => {
    if (ticker !== "EXMP") return missing(asOf);
    const all = PRICES.EXMP.map(Number);
    const mean = (n) => (all.slice(-n).reduce((a, b) => a + b, 0) / n).toFixed(2);
    const year = all.slice(-252);
    const technicals = { ticker, rsi: "57.31", ma50: mean(50), ma200: mean(200), sessions: all.length, range52w: { high: (Math.max(...year) * 1.012).toFixed(2), low: (Math.min(...year) * 0.988).toFixed(2) }, atr14: "1.12", realizedVol20d: "0.284", relVolume20d: "1.10" };
    return ok("tiingo", CLOSE_AT, { technicals });
  },
};

// ── Filings ──
const company = (ticker, { eps, shares, revenue }) => {
  const year = (fiscalYear, i) => {
    const at = 1 - i * 0.07;
    return { periodEnd: `${fiscalYear}-12-31`, fiscalYear, revenue: String(Math.round(revenue * at)), costOfRevenue: String(Math.round(revenue * at * 0.61)), eps: String(Number((eps * at).toFixed(2))), sharesOutstanding: String(shares), epsBasisDate: `${fiscalYear + 1}-02-18`, sharesBasisDate: `${fiscalYear + 1}-02-12` };
  };
  const years = [2025, 2024, 2023, 2022, 2021];
  return {
    ticker,
    sharesOutstanding: String(shares),
    eps: String(eps),
    epsPeriodEnd: "2025-12-31",
    epsFiscalYear: 2025,
    epsBasisDate: "2026-02-18",
    sharesBasisDate: "2026-02-12",
    annualHistory: years.map(year),
    annualFilings: years.map((fiscalYear) => ({ fiscalYear, firstFiled: `${fiscalYear + 1}-02-18`, lastFiled: `${fiscalYear + 1}-02-18`, averageShares: String(shares) })),
    netCash: { date: "2026-09-30", cash: "912000000", debt: "640000000", accession: "0000000001-26-000003" },
    reportFigures: true,
  };
};
const COMPANIES = {
  EXMP: company("EXMP", { eps: 2.5, shares: 120_300_000, revenue: 3_120_000_000 }),
  PEERA: company("PEERA", { eps: 5.25, shares: 72_000_000, revenue: 4_020_000_000 }),
  PEERB: company("PEERB", { eps: 2.03, shares: 94_000_000, revenue: 1_610_000_000 }),
  PEERC: company("PEERC", { eps: 10.03, shares: 50_100_000, revenue: 5_330_000_000 }),
};

const filing = (doc) => `https://www.sec.gov/Archives/edgar/data/1/00000000012600000${doc}`;
const filings = {
  getNews: async (ticker, asOf) =>
    ok("sec-edgar", asOf, {
      news: {
        ticker,
        items: [
          { headline: "Unregistered sales of equity securities (8-K Item 3.02)", url: filing("2/exmp-8k.htm"), publishedAt: "2026-12-11T21:05:00.000Z", category: "offerings" },
          { headline: "Officer change (8-K Item 5.02)", url: filing("4/exmp-8k.htm"), publishedAt: "2026-12-02T21:05:00.000Z", category: "leadership" },
        ],
        reach: { wire: null, newsroom: null },
      },
    }),
};

// ── Macro and sector. The readers date an official source with a day and no time, as these are. ──
const derived = { derivedAt: "2027-01-04T06:00:00.000Z", horizonTags: ["mid"] };
const macroNarrative = {
  getNarrative: async () =>
    ok("macro-narrative-kv-cache", "2027-01-04T06:00:00.000Z", {
      edition: {
        schemaVersion: 1,
        asOf: "2027-01-04T06:00:00.000Z",
        health: [],
        units: [
          {
            driverClass: "D1",
            altitude: "macro",
            text: "The Federal Reserve held its policy rate steady on December 16 and said incoming data would guide the next step.",
            scenarios: ["If inflation keeps cooling, borrowing costs can ease through the year.", "If it stalls, rates stay higher for longer."],
            sourceName: "Federal Reserve",
            attributionUrl: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261216a.htm",
            publishedAt: "2026-12-16T00:00:00.000Z",
            ...derived,
          },
          {
            driverClass: "D2",
            altitude: "macro",
            text: "Consumer prices rose more slowly than a year earlier, led by shelter.",
            sourceName: "Bureau of Labor Statistics",
            attributionUrl: "https://www.bls.gov/news.release/cpi.nr0.htm",
            publishedAt: "2026-12-10T00:00:00.000Z",
            ...derived,
          },
        ],
      },
    }),
};
const sectorNarrative = {
  getNarrative: async (bucketId) =>
    ok("sector-narrative-kv-cache", "2027-01-04T06:00:00.000Z", {
      edition: {
        schemaVersion: 1,
        asOf: "2027-01-04T06:00:00.000Z",
        health: [],
        bucketId,
        units: [
          {
            driverClass: "S2",
            altitude: "sector",
            text: "Orders for factory equipment were little changed, and suppliers described longer approval times.",
            sourceName: "U.S. Securities and Exchange Commission (EDGAR)",
            attributionUrl: filing("1/exmp-10q.htm"),
            publishedAt: "2026-11-05T00:00:00.000Z",
            ...derived,
          },
        ],
      },
    }),
};
const level = (key, series, now, monthAgo) => ({ kind: "level", key, source: { feed: "fred", series: [series] }, now: { value: now, date: "2026-12-31" }, lookbacks: { d30: { value: monthAgo, date: "2026-12-01" }, d90: null, d365: null }, range1y: null, typicalMove: null });
/** Two rows whose values no page of this site may repeat, and one that is free to. */
const measurements = [level("vix", "VIXCLS", "14.62", "17.35"), level("sp500", "SP500", "6123.45", "6041.10"), level("treasury-10y", "DGS10", "4.18", "4.22")];
const macro = {
  getClassification: async (asOf) => ok("macro-kv-cache", "2026-12-31T00:00:00Z", { classification: { edition: "made-up", eventDriver: "none", partsAsOf: {}, asOf, signals: [], readings: [], quotable: [], measurements } }),
};
const macroCalendar = {
  getCalendar: async (asOf) => ok("macro-calendar-kv-cache", asOf, { edition: { schemaVersion: 1, asOf, health: [], rows: [{ event: "fomc", date: "2027-01-27", source: "federalreserve.gov", dataAsOf: "2027-01-01" }] } }),
};

const ports = {
  quotes,
  fundamentals: { getFundamentals: async (ticker, asOf) => (COMPANIES[ticker] ? ok("sec-edgar", asOf, { fundamentals: COMPANIES[ticker] }) : missing(asOf)) },
  filings,
  sector: {
    getIdentity: async (ticker, asOf) => ok("sec-edgar", asOf, { identity: { ticker, sector: "Special Industry Machinery", sic: "3550" } }),
    getPeers: async (ticker, asOf) => ok("sec-edgar-peers", asOf, { sector: { ticker, sector: "Special Industry Machinery", sic: "3550", peers: ["PEERA", "PEERB", "PEERC"] } }),
  },
  moveProfile: {
    getMoveProfile: async (ticker) => {
      const moveProfile = computeMoveProfile(ticker, DAYS.map((date, i) => ({ date, close: parse(PRICES.EXMP[i]) })), DAYS[0]);
      const long = longPricesOf(DAYS.map((date, i) => ({ date, close: PRICES.EXMP[i] })), { splits: { heldFrom: DAYS[0], through: LAST_CLOSE, splits: [] }, unlisted: [], isShort: () => false });
      return ok("tiingo", CLOSE_AT, { moveProfile, long });
    },
  },
  macro,
  macroNarrative,
  macroCalendar,
  macroEvents: new ReturningStubMacroEventAdapter(),
  sectorNarrative,
  // A Free analysis asks none of these.
  news: new InertNewsAdapter(),
  newsroom: new InertNewsAdapter(),
  insiders: new InertInsidersAdapter(),
  optionsAnalytics: new InertOptionsAnalyticsAdapter(),
  largeTrades: new InertLargeTradesAdapter(),
  shortInterest: new InertShortInterestAdapter(),
  earnings: new InertEarningsAdapter(),
  voices: new InertVoicesAdapter(),
  fundFacts: { getFundFacts: async () => ({ state: "not-applicable" }) },
  fundHoldings: { getHoldings: async () => ({ state: "absent", reason: "no-filing" }), getReports: async () => null },
};

// ── The Oracle's answers ──
const NEAR = { leansOn: "The price has held above its December low, and the last pullback was short.", wouldProveWrong: "A close below $46.90, the December low, would undo it." };
const UP = {
  leansOn:
    "Orders have held up while the shares slipped behind the market. The stock trades near 19 times fiscal 2025 earnings, under the middle of its peers. The next report should show whether approval times are easing. That would take the price back to where it stood in early November, about $53.",
  wouldProveWrong: "A close below $42.62, the 52-week low, would mean the recovery has failed.",
};
const DOWN = {
  leansOn: "Suppliers describe longer approval times, and orders have stopped growing. The shares have fallen since October without looking cheap beside their peers.",
  wouldProveWrong: "A close above $56.13, the October high, would mean buyers look past the slower orders.",
};
const FAR = { leansOn: "Earnings are steady and the sector's order data is flat.", wouldProveWrong: "Two quarters of falling orders would undo it." };
const answer = (near, mid, far, midSays) => ({ near: { move: near, ...NEAR }, mid: { move: mid, ...midSays }, far: { move: far, ...FAR } });
const call = answer("0.031", "0.0995", "0.14", UP);
const fall = (near) => answer(near, "-0.07", "-0.09", DOWN);

/** What the server is given in each case. The names are the fixtures'. */
const CASES = {
  /** A 3-month call. */
  call: { answers: [call, answer("0.024", "0.081", "0.12", UP)] },
  /** The same analysis asked for again: the app sends the copy it kept, on one line. A capture may meet either. */
  "call-again": { answers: [call, answer("0.024", "0.081", "0.12", UP)], again: true },
  /** The two answers split at every date. */
  split: { answers: [call, fall("-0.02")] },
  /** They split at 3 months and agree on 2 weeks: the app then gives a 2-week call. */
  "split-2-weeks": { answers: [call, fall("0.012")] },
  /** No 3-month price: the macro board is out. */
  none: { answers: [call, call], ports: { macro: { getClassification: async (asOf) => missing(asOf) } } },
  /** A 3-month call with the one-page Outlook switched off: the three cards the app drew until 26 December. */
  cards: { answers: [call, answer("0.024", "0.081", "0.12", UP)], closed: ["outlook-page.live"] },
};

const store = () => {
  const kept = new Map();
  return { read: async (key) => kept.get(key) ?? null, write: async (key, value) => void kept.set(key, value) };
};

async function streamOf({ answers, ports: down = {}, closed = [], again = false }) {
  let asked = 0;
  const never = async () => {
    throw new Error("a call this analysis must not make");
  };
  const deps = {
    factPorts: { ...ports, ...down },
    model: { generate: never },
    modelId: "made-up",
    oracle: {
      reasoner: {
        reason: async (_prompt, _signal, twice) => {
          const said = answers[asked++];
          twice?.onAnswering?.();
          return said;
        },
      },
      sectionsWriter: { write: async () => ({ newsSelection: [], voicesSelection: [] }) },
      reasonerModelId: "made-up",
      sectionsWriterModelId: "made-up",
    },
    flags: { get: async (key) => OPEN.has(key) && !closed.includes(key) },
    artifacts: store(),
    outlookStore: store(),
    macroEditionRows: async () => ({ ok: true, measurements }),
    recall: { isRecalled: async () => false, recallWatermark: async () => null },
    singleFlight: new SingleFlight(),
    now: () => Date.parse(NOW),
    emit: () => undefined,
    emitAudit: () => undefined,
    emitScoring: () => undefined,
    emitWarmHit: () => undefined,
    symbolTable: async () => ({ ok: true, lookup: () => true }),
  };
  const app = createApp(() => deps);
  const ask = async () => {
    const waits = [];
    const request = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker: "EXMP", profile: "reduced" }) };
    const res = await app.request("/synthesize", request, {}, { waitUntil: (p) => waits.push(p), passThroughOnException: () => undefined });
    if (res.status !== 200) throw new Error(`the app answered ${res.status}: ${await res.text()}`);
    const served = (res.headers.get("x-twiceover-served-omitted-layers") ?? "").split(",").filter((l) => l && l !== "-");
    const admission = { state: "within", capConfigVersion: null, readsUsed30d: 1, tierCap: 10, plan: "free", deferredLayersLit: false, upsellLedgerLive: true, servedOmittedLayers: served, stockLinkCopyLive: STOCK_LINK_COPY_LIVE, anonymousReadOfferLive: true };
    const body = await new Response(composeAdmissionStream(res.body, admission, undefined, { kind: "live-only" })).text();
    await Promise.allSettled(waits);
    return body;
  };
  const first = await ask();
  return again ? ask() : first;
}

// The app logs to the console as a Worker does. The streams alone go to stdout.
for (const level of ["log", "info", "warn", "error", "debug"]) console[level] = (...a) => process.stderr.write(`${a.map(String).join(" ")}\n`);
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [RealDate.parse(NOW)]));
  }
  static now() {
    return RealDate.parse(NOW);
  }
};
const out = {};
for (const [name, given] of Object.entries(CASES)) out[name] = await streamOf(given);
// A deadline of the app's may still be running, so the run ends itself, once the pipe has taken all of it.
process.stdout.write(JSON.stringify(out), () => process.exit(0));

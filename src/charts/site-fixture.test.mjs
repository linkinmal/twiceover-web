/**
 * The home page's analysis figures follow from `src/data/home-read.json`, the one real read
 * (stock-analyst-platform#3046). Each is asserted as a derivation from the file, never as a typed
 * number: the defect this replaces was a stated figure ("50-DMA 175.43") authored beside the series it
 * summarizes, with nothing binding the two. The few literals below are the Designer's spec for the
 * invented book, restated so a change to the rule that derives them shows up as a failing line.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import READ from "../data/home-read.json" with { type: "json" };
import {
  AS_OF,
  BAND_CARDS,
  COMPANY_NAME,
  FUNDAMENTALS,
  INSIDER_FIGURES,
  OUTLOOK_HISTORY,
  PORTFOLIO,
  READ_CAPTION,
  READ_DAY,
  READ_DAY_WORDS,
  SPOT,
  SPREAD,
  SPREAD_ROW,
  TECHNICALS,
  TECHNICALS_ROWS,
  TECHNICALS_SERIES,
  exampleOn,
  money,
  shortDate,
  signedMoney,
  signedPct,
  spreadPnlAt,
} from "./site-fixture.mjs";

const SRC = new URL("..", import.meta.url).pathname;
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

describe("the page states the read, not a copy of it", () => {
  it("takes the price, the instant and the company from the file", () => {
    expect.soft(SPOT).toBe(Number(READ.price.value));
    expect.soft(AS_OF).toBe(READ.readAsOf);
    expect.soft(COMPANY_NAME).toBe(READ.company);
  });

  it("captions the analysis cards with the read's own day", () => {
    // Growth's words on #4746: the plan the read was run on is said here, once.
    expect(exampleOn(READ_DAY).caption).toBe(`A real Premium analysis of ${READ.ticker}, as it read on ${READ_DAY_WORDS}.`);
    expect(READ_CAPTION).toMatch(new RegExp(`^A real Premium analysis of ${READ.ticker}\\b`));
  });
});

describe("Technicals and levels are the file's series and levels", () => {
  it("plots all 90 sessions of the file's line, with its own dates", () => {
    expect(TECHNICALS_SERIES).toHaveLength(READ.technicals.line.length);
    expect(TECHNICALS_SERIES.map((s) => [s.date, Number(s.close)])).toEqual(READ.technicals.line);
  });

  it("gives the Outlook chart the last 21 of the same series, never a second one", () => {
    expect(OUTLOOK_HISTORY).toEqual(TECHNICALS_SERIES.slice(-21));
  });

  it("states the 50- and 200-DMA as the pipeline states them, not as the series' average", () => {
    expect.soft(TECHNICALS.ma50).toBe(READ.technicals.ma50);
    expect.soft(TECHNICALS.ma200).toBe(READ.technicals.ma200);
    expect.soft(TECHNICALS_ROWS.find((r) => r.label === "50-DMA").value).toBe(money(Number(READ.technicals.ma50)));
    expect.soft(TECHNICALS_ROWS.find((r) => r.label === "RSI").value).toBe(READ.technicals.rsi);
  });
});

describe("the Fundamentals card", () => {
  it("carries the file's revenue, EPS, market cap and P/E", () => {
    expect.soft(FUNDAMENTALS.revenue).toBe(READ.fundamentals.revenue);
    expect.soft(FUNDAMENTALS.marketCap).toBe(READ.fundamentals.marketCap);
    expect.soft(FUNDAMENTALS.eps).toBe(Number(READ.fundamentals.eps));
    expect.soft(FUNDAMENTALS.peTrailing).toBe(`${Number(READ.fundamentals.peTrailing).toFixed(1)}×`);
  });
});

describe("the Insiders figures follow from the file's rows", () => {
  it("counts sells and plan trades, and states the net", () => {
    expect.soft(INSIDER_FIGURES.underPlan).toBe(`${READ.insiders.sells.filter((s) => s.plan).length} of ${READ.insiders.sells.length} sells`);
    expect.soft(INSIDER_FIGURES.net).toBe(`−$${Math.abs(READ.insiders.netUsdM).toFixed(1)}M`);
    expect.soft(INSIDER_FIGURES.counts).toMatch(new RegExp(`^${READ.insiders.sells.length} sells? · ${READ.insiders.buys.length} buys?$`));
  });
});

describe("the invented position, on the read's ticker, derives from its rule", () => {
  it("puts the strikes at the $5 levels nearest −5% and +3% of spot", () => {
    expect.soft(SPREAD.lowerStrike).toBe(Math.round((SPOT * 0.95) / 5) * 5);
    expect.soft(SPREAD.upperStrike).toBe(Math.round((SPOT * 1.03) / 5) * 5);
    expect.soft(SPREAD.lowerStrike).toBeLessThan(SPOT);
    expect.soft(SPREAD.upperStrike).toBeGreaterThan(SPOT);
  });

  it("expires on a third Friday about three months out, well past 60 days", () => {
    const read = Date.parse(`${AS_OF.slice(0, 10)}T00:00:00Z`);
    const expiry = new Date(`${SPREAD.expiryIso}T00:00:00Z`);
    expect.soft(expiry.getUTCDay()).toBe(5);
    expect.soft(expiry.getUTCDate()).toBeGreaterThanOrEqual(15);
    expect.soft(expiry.getUTCDate()).toBeLessThanOrEqual(21);
    expect.soft((expiry.getTime() - read) / 86_400_000).toBeGreaterThanOrEqual(60);
    expect.soft(SPREAD.expiry).toBe(shortDate(SPREAD.expiryIso));
  });

  it("debits 41% of the width, and every figure falls out of the sampler", () => {
    // Two contracts of 100 shares.
    const width = SPREAD.upperStrike - SPREAD.lowerStrike;
    expect.soft(SPREAD.debitPerShare).toBeCloseTo(width * 0.41, 6);
    expect.soft(SPREAD.netDebit).toBeCloseTo(width * 82, 6);
    expect.soft(SPREAD.breakeven).toBeCloseTo(SPREAD.lowerStrike + width * 0.41, 6);
    expect.soft(spreadPnlAt(SPREAD.lowerStrike)).toBeCloseTo(-width * 82, 6);
    expect.soft(spreadPnlAt(SPREAD.upperStrike)).toBeCloseTo(width * 118, 6);
    expect.soft(spreadPnlAt(SPREAD.breakeven)).toBeCloseTo(0, 6);
  });

  it("derives the Portfolio row's percent from the debit", () => {
    expect.soft(SPREAD_ROW.ticker).toBe(READ.ticker);
    expect.soft(SPREAD_ROW.pct).toBeCloseTo((SPREAD_ROW.pnl / SPREAD.netDebit) * 100, 1);
    expect.soft(signedMoney(-462)).toBe("−$462");
    expect.soft(signedPct(SPREAD_ROW.pct)).toBe("+49.4%");
    expect.soft(PORTFOLIO.openPnl).toBe(PORTFOLIO.rows.reduce((s, r) => s + r.pnl, 0));
  });

  it("orders the rows by rule state, reached first", () => {
    const rank = { reached: 0, approaching: 1, "not-met": 2 };
    const ranks = PORTFOLIO.rows.map((r) => rank[r.rule.state]);
    expect([...ranks].sort()).toEqual(ranks);
  });
});

describe("what the page may and may not print (Security, #3046)", () => {
  const cardText = JSON.stringify(BAND_CARDS);

  it("never prints a literal @handle, in a card or in any page source", () => {
    expect(cardText).not.toContain("@handle");
    const offenders = walk(SRC)
      .filter((p) => /\.(astro|mjs|js|css)$/.test(p) && !p.endsWith(".test.mjs"))
      .filter((p) => readFileSync(p, "utf8").includes("@handle"));
    expect(offenders).toEqual([]);
  });

  it("prints no real handle, link or X styling for the one post", () => {
    expect(cardText).not.toMatch(/@\w|https?:|x\.com/i);
    expect(BAND_CARDS.voices).toEqual([{ ourRead: [shortDate(READ.voices.posted), READ.voices.ourRead] }]);
  });

  it("keeps the band at twelve cards: no news card, and no headline anywhere in the read", () => {
    expect(Object.keys(BAND_CARDS)).toHaveLength(12);
    expect(BAND_CARDS.news).toBeUndefined();
    const { _about, ...data } = READ;
    expect(JSON.stringify(data).toLowerCase()).not.toMatch(/benzinga|finra|cboe|yahoo|headline|https?:/);
  });

  it("never says 'made-up figures' about the analysis on the home page", () => {
    const home = ["pages/index.astro", "components/HeroDeck.astro", "components/AnalysisBand.astro", "components/OutlookBand.astro"];
    for (const f of home) expect.soft(readFileSync(join(SRC, f), "utf8"), f).not.toMatch(/made-up figures/);
    expect(cardText).not.toMatch(/made-up figures/);
  });

  it("states every date the band prints as one the file holds", () => {
    const iso = JSON.stringify(READ).match(/\d{4}-\d{2}-\d{2}/g);
    const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const known = new Set(iso.map((d) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`));
    // The dates the file spells out itself in display strings: the session labels, the options time
    // and the expiry its implied move runs through.
    for (const s of READ.largeTrades.sessions) known.add(s.label);
    known.add(READ.options.at.split(",")[0]);
    known.add(READ.earnings.throughExpiry.split(",")[0]);
    // The read's own day (its ET date), the caption's.
    known.add(READ_DAY_WORDS);
    // The invented position's expiry is derived, not read.
    known.delete(SPREAD.expiry);
    const printed = cardText.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}\b/g) ?? [];
    expect(printed.length).toBeGreaterThan(3);
    for (const d of printed) expect.soft(known.has(d), `${d} is in the file`).toBe(true);
  });
});

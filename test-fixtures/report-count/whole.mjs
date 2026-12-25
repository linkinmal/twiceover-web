/**
 * The two report files for all 31 stocks, as the site's data holds them: the real days, timings and filings of
 * sec-filings.json as they stood on 24 December 2026, and made-up moves. A fresh copy at each call.
 */
import { STOCKS } from "../../src/analysis/stocks.mjs";
import { nyDate } from "../../src/analysis/time.mjs";
import { COVERED } from "../../src/report-count/covered.mjs";
import SEC from "./sec-filings.json" with { type: "json" };

const paged = new Set(STOCKS.map((s) => s.ticker));
const SOURCE = "https://www.example.com/investors";
/** What a person had read by that day, for two of the stocks with no page. */
const JANUARY_14 = { announced: true, date: "2027-01-14", timing: "before the open", source: SOURCE };
const NEXT = { WFC: JANUARY_14, C: JANUARY_14 };

export function wholeData() {
  const reports = {};
  const rows = [];
  for (const [t, { held, filings }] of Object.entries(SEC)) {
    reports[t] = {
      ...(!paged.has(t) && { next: NEXT[t] ? { ...NEXT[t] } : { announced: false, checkedOn: "2026-12-24", source: SOURCE } }),
      reports: held.map(([date, timing]) => {
        const [, , , number, document] = filings.find(([form, , at]) => form === "8-K" && nyDate(at) === date);
        return { date, timing, url: `https://www.sec.gov/Archives/edgar/data/${COVERED[t].cik}/${number.replaceAll("-", "")}/${document}` };
      }),
    };
    held.forEach(([date, timing], i) => rows.push({ t, date, when: timing === "before the open" ? "bmo" : "amc", pct: [1.5, -2.4, 0, 6.1][i] }));
  }
  return { reports, answer: { ok: true, kind: "past-moves", rows, rehearsal: false } };
}

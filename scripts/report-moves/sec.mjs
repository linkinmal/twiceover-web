/**
 * SEC's public list of a company's filings, read politely (stock-analyst-platform#4766): the contact declared with
 * every request is the one the product declares, and the requests go one at a time.
 */
import { COVERED } from "../../src/report-count/covered.mjs";
import { resultsFilings } from "../../src/report-count/filings.mjs";

export const CONTACT = "TwiceOver support@twiceover.io";
const TRIES = 3;
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string[]} tickers
 * @returns {Promise<Record<string, { at: string, day: string, url: string }[] | null>>} each stock's results filings, or
 *   null where SEC did not answer. One that did not holds back none of the others.
 */
export async function readFilings(tickers, { fetch = globalThis.fetch, wait = nap } = {}) {
  const out = {};
  for (const t of tickers) {
    const { cik } = COVERED[t];
    out[t] = null;
    for (let i = 0; i < TRIES && !out[t]; i++) {
      await wait(i ? 10_000 * i : 150);
      try {
        const res = await fetch(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, { headers: { "User-Agent": CONTACT }, redirect: "error", signal: AbortSignal.timeout(30_000) });
        if (res.ok) out[t] = resultsFilings(await res.json(), cik);
      } catch {
        // Tried again, and then left null: the caller says so.
      }
    }
  }
  return out;
}

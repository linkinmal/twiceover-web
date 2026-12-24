/**
 * How a stock moved on its last four reports (stock-analyst-platform#4594, ADR 1201 Amendment 1). Two committed
 * files in src/data/report-moves/, so that a move is added or changed with no capture and no paid run:
 *
 *   reports.json  by ticker: `reports`, newest first, each with the day the company's release came out, its
 *                 `timing` ("before the open", "after the close", or null when the filing and the release do not
 *                 settle it) and the address of the release; `missing`, the reports whose day could not be
 *                 sourced. A report whose next close is not final is `pending`; one with no close is `noClose`.
 *   answer.json   what the price route answered (stock-analyst-platform tools/market-data, past-moves), pasted
 *                 as it came: percentages only.
 *
 * The list also holds stocks with no page, for the count in src/report-count/. Each of those has its `company`
 * and `next` report beside its `reports`, `next` as in stocks.mjs, with `checkedOn` (the day it was read as not
 * announced) in place of `cutDate`.
 *
 * After a company reports: add its row as `pending`, take the oldest off, and take that one's line out of
 * answer.json (a line no report asks for stops the build). Move its `next` on, and `last` in stocks.mjs for a
 * stock with a page, in the same pull request. Once the next close is final, drop `pending`, run
 * `node scripts/analysis/report-list.mjs SYMBOL ...`, hand the list to the route and put the answer's lines into
 * answer.json in place of that stock's.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OFF, REPORT_MOVES_LIVE, analysisDataDir, isPreview } from "./config.mjs";
import { isSecLink } from "./links.mjs";
import { STOCKS, stockFor } from "./stocks.mjs";
import { isDay } from "./time.mjs";

const TIMINGS = { "before the open": "bmo", "after the close": "amc" };
export const SHOWN_REPORTS = 4;

/** Beside the records' folder, so a fixture build that points elsewhere brings its own. */
export const movesDir = (env) => join(analysisDataDir(env), "..", "report-moves");

const refuse = (why) => {
  throw new Error(`report moves: ${why}`);
};

/** A report the route can be asked about. */
const asked = (r) => r.timing !== null && !r.pending && !r.noClose;

/** The route's request: every report it can answer, in its words. */
export const reportList = (reports) =>
  Object.entries(reports).flatMap(([t, entry]) => entry.reports.filter(asked).map((r) => ({ t, date: r.date, when: TIMINGS[r.timing] })));

/**
 * One stock's rows as the page draws them, or why the build stops: a list and an answer that disagree would
 * print one report's move beside another, and a list that stops before the stock's last report would read as
 * the last four.
 *
 * @returns {{ rows: { date: string, url: string, timing: string | null, pending: boolean, move: number | null }[], missing: number }}
 */
export function stockMoves(ticker, entry, answer, stock) {
  const { reports, missing = 0 } = entry;
  if (!Array.isArray(reports) || !Number.isInteger(missing) || missing < 0) refuse(`${ticker} has no list of reports`);
  if (reports.length + missing > SHOWN_REPORTS) refuse(`${ticker} lists more than ${SHOWN_REPORTS} reports`);
  if (answer?.ok !== true || answer.kind !== "past-moves" || answer.source !== "Tiingo" || !Array.isArray(answer.rows)) refuse("answer.json is not the price route's answer");
  if (answer.rehearsal !== false) refuse("answer.json is a rehearsal's answer, made from made-up prices");
  if (stock && !(reports[0]?.date >= stock.last.date)) refuse(`${ticker} reported on ${stock.last.date} and reports.json stops before it`);

  const rows = reports.map((r, i) => {
    const at = `${ticker} ${r.date}`;
    if (!isDay(r.date)) refuse(`${at} is not a date`);
    if (i && !(r.date < reports[i - 1].date)) refuse(`${at} is not older than the row above it`);
    if (r.timing !== null && !Object.hasOwn(TIMINGS, r.timing)) refuse(`${at}: a timing is "before the open", "after the close" or null`);
    if (!isSecLink(r.url)) refuse(`${at} does not link the company's filing on sec.gov`);
    const answers = answer.rows.filter((a) => a.t === ticker && a.date === r.date);
    if (!asked(r)) {
      if (answers.length) refuse(`${at} has an answer and is marked as having none`);
      return { date: r.date, url: r.url, timing: r.timing, pending: Boolean(r.pending), move: null };
    }
    if (answers.length !== 1 || answers[0].when !== TIMINGS[r.timing] || !Number.isFinite(answers[0].pct)) refuse(`${at}: answer.json has no move for it, ${r.timing}`);
    return { date: r.date, url: r.url, timing: r.timing, pending: false, move: answers[0].pct };
  });
  return { rows, missing };
}

/**
 * Every line of the answer is one a report asks for, once each: the answer is committed to a public repository,
 * and holds what the pages show and no more.
 */
export function refuseSurplus(reports, answer) {
  const wanted = new Set(reportList(reports).map((r) => `${r.t} ${r.date} ${r.when}`));
  const left = answer.rows.find((a) => !wanted.delete(`${a.t} ${a.date} ${a.when}`));
  if (left) refuse(`answer.json has a line no report asks for: ${left.t} ${left.date} ${left.when}`);
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/**
 * The block for one stock's page, or null for no block. A release shows it for the tickers in REPORT_MOVES_LIVE;
 * a preview shows every stock the list holds, so a page can be read before it is switched on.
 */
export function reportMovesFor(ticker, { env = process.env, live = REPORT_MOVES_LIVE, off = OFF, stocks = env.ANALYSIS_DATA_DIR ? null : STOCKS } = {}) {
  const released = live.includes(ticker);
  if (off.includes(ticker) || (!released && !isPreview(env))) return null;
  const [listFile, answerFile] = ["reports.json", "answer.json"].map((name) => join(movesDir(env), name));
  const reports = existsSync(listFile) && existsSync(answerFile) ? readJson(listFile) : {};
  if (!reports[ticker]) {
    if (released) refuse(`${ticker} is in REPORT_MOVES_LIVE, and reports.json does not list it or answer.json is not there`);
    return null;
  }
  const answer = readJson(answerFile);
  const moves = stockMoves(ticker, reports[ticker], answer, stocks && stockFor(ticker, stocks));
  refuseSurplus(reports, answer);
  return moves;
}

#!/usr/bin/env node
/**
 * How far each stock moved on its report, in percent (stock-analyst-platform#4766, ADR 1211 Decision 2). Run by
 * .github/workflows/site-data.yml on the one step that holds the price key. It prints and writes tickers, dates,
 * percentages and our own words, and nothing else.
 *
 *   node scripts/report-moves/moves.mjs found.json answers.json
 *   env: TIINGO_API_TOKEN; RECHECK
 *
 * found.json is find.mjs's. answers.json is a list with an answer for each of its reports, a refusal in its place among
 * them: add.mjs leaves that report out, and the run ends red with its name.
 *
 * With RECHECK=true the reports are ones whose move is held. Each is asked again, and the command fails if one differs
 * or is not answered. It writes no file.
 *
 * The sum is the one stock-analyst-platform's tools/market-data/past-moves.mjs does, for one report (series.mjs has
 * the arithmetic). A report after the close (amc) is the next session's close over that day's; one before the open
 * (bmo) is that day's close over the session before.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { addDays, isDay, nyDate } from "../../src/analysis/time.mjs";
import { moveIn } from "../../src/report-count/add-reports.mjs";
import { COVERED } from "../../src/report-count/covered.mjs";
import { isFinal } from "../../src/report-count/filings.mjs";
import { move, rebase, unshownSplit } from "./series.mjs";
import { Refusal, reasonOf, sessionBars } from "./tiingo.mjs";

/** @param {(ticker: string, start: string, end: string) => Promise<object>} read a stock's bars, by day */
async function reportMove({ t, date, when }, now, read) {
  if (!isFinal(date, now)) throw new Refusal(`${t} ${date}: that close is not final yet`);
  // From ten days before the report, past any holiday, through today: the app puts every close on today's share
  // basis, so a split since the report moves which cent a close rounds to.
  const window = [addDays(date, -10), nyDate(now)];
  // SPY trades every session, so its dates are the calendar: a day the stock lacks is a missing bar, not a closed
  // market, and is refused rather than measured across. (src/book/trading-days.mjs begins after the reports held.)
  const sessions = Object.keys(await read("SPY", ...window)).sort();
  const bars = await read(t, ...window);
  const series = rebase(bars);
  const split = unshownSplit(series);
  if (split) throw new Refusal(`${t}: the split on ${split} does not match the prices`);
  const i = sessions.indexOf(date);
  if (i < 0) throw new Refusal(`${t} ${date}: not a session`);
  const [from, to] = when === "amc" ? [date, sessions[i + 1]] : [sessions[i - 1], date];
  if (!from) throw new Refusal(`${t} ${date}: no session before it`);
  if (!to || !isFinal(to, now)) throw new Refusal(`${t} ${date}: the close after it is not final yet`);
  const lacks = [from, to].filter((d) => !(d in bars));
  if (lacks.length) throw new Refusal(`${t} ${date}: no close for ${lacks.join(", ")}`);
  return move(series.at[from].close, series.at[to].close);
}

/**
 * Asked one report at a time, so one with no close holds back none of the others. At most one report a stock, so a list
 * cannot ask for a run of a stock's daily moves.
 */
export async function answersFor(rows, { token, now, fetch }) {
  const known = Array.isArray(rows) && rows.every((r) => typeof r?.t === "string" && Object.hasOwn(COVERED, r.t) && isDay(r.date) && ["amc", "bmo"].includes(r.when));
  if (!known || new Set(rows.map((r) => r.t)).size !== rows.length) throw new Refusal("the found reports are not in the form find.mjs writes");
  const key = (token ?? "").trim();
  if (!key) throw new Refusal("TIINGO_API_TOKEN is not set");
  const read = (ticker, start, end) => sessionBars(ticker, start, end, { token: key, fetch });
  const out = [];
  for (const { t, date, when } of rows) {
    try {
      const pct = await reportMove({ t, date, when }, now, read);
      out.push({ ok: true, kind: "past-moves", rows: [{ t, date, when, pct }], rehearsal: false });
    } catch (e) {
      out.push({ ok: false, why: reasonOf(e) });
    }
  }
  return out;
}

/** @returns {Promise<boolean>} whether the step passes: a refusal is an answer, so only a recheck can say no */
export async function main([found, answers], { env = process.env, now = new Date(), fetch = globalThis.fetch, log = console.log } = {}) {
  const { rows } = JSON.parse(readFileSync(found, "utf8"));
  const got = await answersFor(rows, { token: env.TIINGO_API_TOKEN, now, fetch });
  got.forEach((a, i) => log(a.ok ? `Answered: ${rows[i].t} ${rows[i].date}` : `REFUSED: ${a.why}`));
  if (env.RECHECK !== "true") {
    writeFileSync(answers, `${JSON.stringify(got, null, 1)}\n`);
    return true;
  }
  const differ = rows.map((r, i) => ({ ...r, again: moveIn(got[i], r) })).filter((r) => r.again !== r.pct);
  for (const { t, date, pct, again } of differ) log(`DIFFERS: ${t} ${date}: ${pct}% is held, and asked again it is ${again === null ? "not answered" : `${again}%`}`);
  log(`${rows.length - differ.length} of ${rows.length} moves agree.`);
  return rows.length > 0 && !differ.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (ok) => {
      if (!ok) process.exitCode = 1;
    },
    (e) => {
      console.error(`Moves: ${reasonOf(e)}`);
      process.exitCode = 1;
    },
  );
}

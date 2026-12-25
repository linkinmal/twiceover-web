#!/usr/bin/env node
/**
 * Finds the reports that are out and not in the data, from SEC's public lists (stock-analyst-platform#4766, ADR 1211
 * Decision 2). It needs no key and changes nothing. Run by .github/workflows/site-data.yml.
 *
 *   node scripts/report-moves/find.mjs --out found.json [--data <dir>]
 *
 * found.json: `rows`, each placed report whose move can be asked for now, `{ t, date, timing, when, url }`; and `look`,
 * a line for each thing a person has to look at, in our words only. A placed report whose closing price is not final
 * yet waits for the next run. It exits 0 whatever it found: what to do about `look` is the workflow's last step. In a
 * workflow it also sets the step's output `found`, true when there is a move to ask for.
 *
 * With RECHECK=true in the environment it does not read SEC. `rows` is then each stock's newest report with a move in
 * the data, that move beside it as `pct`, for moves.mjs to ask again.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { addDays, nyDate } from "../../src/analysis/time.mjs";
import { WHEN } from "../../src/report-count/add-reports.mjs";
import { closeDayOf, isFinal, placeReport } from "../../src/report-count/filings.mjs";
import { readData, withNext } from "./data.mjs";
import { readFilings } from "./sec.mjs";

/** The runs are Tuesday to Saturday, so a filing is fresh in at least one of them. Later, the late check has it. */
const FRESH_DAYS = 3;

export async function find({ reports, now, filings }) {
  const rows = [];
  const look = [];
  const notes = [];
  const freshFrom = addDays(nyDate(now), -FRESH_DAYS);
  for (const [t, entry] of Object.entries(reports)) {
    if (!filings[t]) {
      look.push(`${t}: SEC's list of its filings could not be read`);
      continue;
    }
    const got = placeReport(withNext(t, entry), filings[t]);
    for (const f of got.look) (f.day >= freshFrom ? look : notes).push(`${t}: a results filing of ${f.day} is not in: ${f.why}`);
    for (const f of got.other) notes.push(`${t}: the filing of ${f.day} is not its report`);
    if (!got.row) continue;
    const { date, timing, url } = got.row;
    if (isFinal(closeDayOf(got.row), now)) rows.push({ t, date, timing, when: WHEN[timing], url });
    else notes.push(`${t}: its report of ${date} waits for a final close`);
  }
  return { rows, look, notes };
}

export function held({ reports, answer }) {
  const rows = [];
  const notes = [];
  for (const [t, entry] of Object.entries(reports)) {
    const moveOf = (r) => answer.rows.find((a) => a.t === t && a.date === r.date && a.when === WHEN[r.timing]);
    const newest = entry.reports.find(moveOf);
    if (newest) rows.push({ t, date: newest.date, timing: newest.timing, when: WHEN[newest.timing], pct: moveOf(newest).pct });
    else notes.push(`${t}: no move is held`);
  }
  return { rows, look: [], notes };
}

export async function main(argv, { env = process.env, now = new Date(), read = readFilings, log = console.log } = {}) {
  const { values: a } = parseArgs({ args: argv, options: { out: { type: "string" }, data: { type: "string" } } });
  if (!a.out) throw new Error("--out names the file to write");
  const { reports, answer } = readData(a.data);
  const recheck = env.RECHECK === "true";
  const { rows, look, notes } = recheck ? held({ reports, answer }) : await find({ reports, now, filings: await read(Object.keys(reports)) });
  writeFileSync(a.out, `${JSON.stringify({ rows, look }, null, 1)}\n`);
  for (const r of rows) log(`${recheck ? "To ask again" : "Found"}: ${r.t} ${r.date}, ${r.timing}`);
  for (const n of notes) log(`Left: ${n}`);
  for (const l of look) log(`LOOK: ${l}`);
  if (!rows.length) log("No report to add.");
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `found=${rows.length > 0}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`Find: ${e.message}`);
    process.exit(1);
  });
}

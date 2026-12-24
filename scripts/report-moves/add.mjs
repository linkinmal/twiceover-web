#!/usr/bin/env node
/**
 * Puts the found reports and their moves into the data (stock-analyst-platform#4766). No key and no network. Run by
 * site-data.yml in stock-analyst-platform; ci/check-site-data.mjs judges the result before anything is pushed.
 *
 *   node scripts/report-moves/add.mjs --found found.json --answers answers.json --message message.txt --look look.txt
 *                                     [--data <dir>]
 *
 * answers.json is a list of the price job's answers, one report each. A report without a usable one is left out and
 * the others go in. message.txt, the commit's, is written only when a file changed: a report went in, or a person's
 * edit was put back in the form the files are written in. look.txt holds a line for each thing left for a person, and
 * is empty when there is none. Both hold only our own words, tickers and dates.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isDay } from "../../src/analysis/time.mjs";
import { addReports } from "../../src/report-count/add-reports.mjs";
import { COVERED } from "../../src/report-count/covered.mjs";
import { readData, writeData } from "./data.mjs";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));

export function main(argv, { log = console.log } = {}) {
  const { values: a } = parseArgs({ args: argv, options: Object.fromEntries(["found", "answers", "message", "look", "data"].map((k) => [k, { type: "string" }])) });
  const { rows, look } = json(a.found);
  const answers = json(a.answers);
  const known = Array.isArray(rows) && rows.every((r) => Object.hasOwn(COVERED, r?.t) && isDay(r.date)) && Array.isArray(look) && look.every((l) => typeof l === "string");
  if (!known || !Array.isArray(answers)) throw new Error("the found reports or their answers are not in the form this job writes");
  const { added, unanswered, ...data } = addReports(readData(a.data), rows, answers);
  const changed = writeData(a.data, data);
  const names = added.map(({ t, date }) => `${t} ${date}`).join(", ");
  if (changed) writeFileSync(a.message, added.length ? `Report moves: ${names}\n` : "Spacing only\n");
  writeFileSync(a.look, [...look, ...unanswered.map(({ t, date }) => `${t}: the price job gave no move for its report of ${date}`)].map((l) => `${l}\n`).join(""));
  log(added.length ? `Added: ${names}` : changed ? "No report to add. The files are put back in their form." : "Nothing to change.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`Add: ${e.message}`);
    process.exit(1);
  }
}

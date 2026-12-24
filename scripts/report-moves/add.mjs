#!/usr/bin/env node
/**
 * Puts the found reports and their moves into the data (stock-analyst-platform#4766). No key and no network. Run by
 * site-data.yml in stock-analyst-platform; ci/check-site-data.mjs judges the result before anything is pushed.
 *
 *   node scripts/report-moves/add.mjs --found found.json --answers answers.json [--data <dir>] [--message message.txt]
 *
 * answers.json is a list of the price job's answers, one report each. A report without a usable one is left out and
 * named; the others go in. It writes the commit message only when a report went in, from our own tickers and dates.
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
  const { values: a } = parseArgs({ args: argv, options: { found: { type: "string" }, answers: { type: "string" }, data: { type: "string" }, message: { type: "string" } } });
  const { rows } = json(a.found);
  const answers = json(a.answers);
  if (!Array.isArray(rows) || !Array.isArray(answers) || !rows.every((r) => Object.hasOwn(COVERED, r?.t) && isDay(r.date))) throw new Error("the found reports or their answers are not in the form this job writes");
  const { added, unanswered, ...data } = addReports(readData(a.data), rows, answers);
  for (const { t, date } of unanswered) log(`Left out, no move for it: ${t} ${date}`);
  if (!added.length) {
    log("Nothing to add.");
    return;
  }
  writeData(a.data, data);
  const names = added.map(({ t, date }) => `${t} ${date}`).join(", ");
  if (a.message) writeFileSync(a.message, `Report moves: ${names}\n`);
  log(`Added: ${names}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`Add: ${e.message}`);
    process.exit(1);
  }
}

#!/usr/bin/env node
/**
 * The judge of the site's data (ADR 1211 Decision 1; Security's S4 on stock-analyst-platform#4767). A gate of the
 * verify job, on the files scripts/fetch-site-data.sh put in place; and the first thing the job that writes the data
 * runs, before it pushes any. The rules are ci/site-data-rules.mjs.
 *
 *   node ci/check-site-data.mjs [--data <dir>]     default src/data, which holds report-moves/ and analysis/
 */
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nyDate } from "../src/analysis/time.mjs";
import { DATA_FILE, MAX_BYTES, recordFailures, reportFailures } from "./site-data-rules.mjs";

const REPORTS = "report-moves/reports.json";
const ANSWER = "report-moves/answer.json";

/** @returns {{ failures: string[], files: string[] }} */
export function judge(dir, now = new Date()) {
  const failures = [];
  const read = {};
  for (const folder of ["report-moves", "analysis"]) {
    if (!existsSync(join(dir, folder))) continue;
    for (const name of readdirSync(join(dir, folder)).sort()) {
      const path = `${folder}/${name}`;
      const stat = lstatSync(join(dir, path));
      if (!DATA_FILE.test(path) || !stat.isFile()) failures.push(`${folder}/ holds something that is not one of its files`);
      else if (stat.size > MAX_BYTES) failures.push(`${path} is ${stat.size} bytes, more than ${MAX_BYTES}`);
      else {
        try {
          read[path] = JSON.parse(readFileSync(join(dir, path), "utf8"));
        } catch {
          failures.push(`${path} is not JSON`);
        }
      }
    }
  }
  for (const path of [REPORTS, ANSWER]) if (!(path in read) && !failures.some((f) => f.startsWith(path))) failures.push(`${path} is not there`);
  if (REPORTS in read && ANSWER in read) failures.push(...reportFailures(read[REPORTS], read[ANSWER], nyDate(now)));
  for (const [path, record] of Object.entries(read)) if (path.startsWith("analysis/")) failures.push(...recordFailures(path.slice("analysis/".length), record));
  return { failures, files: Object.keys(read) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf("--data");
  const dir = i > -1 ? resolve(process.argv[i + 1]) : join(dirname(fileURLToPath(import.meta.url)), "../src/data");
  const { failures, files } = judge(dir);
  if (failures.length) {
    console.error("SITE DATA REFUSED:\n");
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`Site data passed: ${files.join(", ")}.`);
}

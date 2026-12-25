/** The two report files of a data folder, and each stock's entry with its next report as stored, wherever that is. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stockFor } from "../../src/analysis/stocks.mjs";
import { formatAnswer, formatReports } from "../../src/report-count/add-reports.mjs";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "../../src/data");
const file = (dir, name) => join(resolve(dir ?? HERE), "report-moves", name);

export function readData(dir) {
  const [reports, answer] = ["reports.json", "answer.json"].map((name) => JSON.parse(readFileSync(file(dir, name), "utf8")));
  return { reports, answer };
}

/** Writes both in their one form. @returns {boolean} whether either came out different, spacing included */
export function writeData(dir, { reports, answer }) {
  let changed = false;
  for (const [name, text] of [["reports.json", formatReports(reports)], ["answer.json", formatAnswer(answer)]]) {
    if (readFileSync(file(dir, name), "utf8") === text) continue;
    writeFileSync(file(dir, name), text);
    changed = true;
  }
  return changed;
}

/** A stock with a page has its next report in src/analysis/stocks.mjs, every other beside its reports. */
export const withNext = (t, entry) => ({ ...entry, next: stockFor(t)?.next ?? entry.next });

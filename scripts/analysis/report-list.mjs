#!/usr/bin/env node
/**
 * The request for the price route, from the committed list of reports (stock-analyst-platform#4594):
 *
 *   node scripts/analysis/report-list.mjs > reports-asked.json
 *
 * then, in stock-analyst-platform, `node tools/market-data/ask.mjs past-moves --reports reports-asked.json`, and
 * its answer pasted over src/data/report-moves/answer.json.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { movesDir, reportList } from "../../src/analysis/report-moves.mjs";

console.log(JSON.stringify(reportList(JSON.parse(readFileSync(join(movesDir(process.env), "reports.json"), "utf8")))));

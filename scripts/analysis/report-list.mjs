#!/usr/bin/env node
/**
 * The request for the price route, from the list of reports in the site's data (stock-analyst-platform#4594):
 *
 *   node scripts/analysis/report-list.mjs JPM WFC > reports-asked.json
 *
 * then, in stock-analyst-platform, `node tools/market-data/ask.mjs past-moves --reports reports-asked.json`, and
 * its answer's lines put into answer.json on the `site-data` branch in place of those stocks'. The route takes at most
 * 40 reports a request, which is ten stocks, so name them; with no name the whole list is printed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { movesDir, reportList } from "../../src/analysis/report-moves.mjs";

const named = process.argv.slice(2);
const all = reportList(JSON.parse(readFileSync(join(movesDir(process.env), "reports.json"), "utf8")));
const unknown = named.filter((s) => !all.some((r) => r.t === s));
if (unknown.length) throw new Error(`not in reports.json: ${unknown.join(", ")}`);
console.log(JSON.stringify(named.length ? all.filter((r) => named.includes(r.t)) : all));

#!/usr/bin/env node
/**
 * The newest raw capture of a stock to its published record. Free: it reads two files and writes one.
 *
 *   node scripts/analysis/trim.mjs --ticker JPM [--captures <dir>] [--capture <one capture's folder>] [--out <dir>]
 *
 * It prints what it left out and why it refused what it refused, in our own words. The refused text itself goes to
 * refused.txt beside the raw capture, outside git, for a person to read: captured text is never put in front of an
 * agent that runs this (Security P-5), nor in a log (C1, stock-analyst-platform#4766). Read both, then commit the record on the `site-data` branch: `main` does not keep it,
 * and the next fetch of the data removes it from here.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DEFAULT_DATA_DIR, OFF, PROJECTION_ON } from "../../src/analysis/config.mjs";
import { Fault, saidOf } from "../../src/analysis/fault.mjs";
import { stockFor } from "../../src/analysis/stocks.mjs";
import { leftOutSaid, trim } from "../../src/analysis/trim.mjs";
import { DEFAULT_CAPTURES } from "./capture.mjs";
import { DATED_STOCKS } from "./dated-stocks.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const sha256 = (s) => `sha256:${createHash("sha256").update(s).digest("hex")}`;

export function newestCapture(captures, ticker) {
  const dir = join(captures, ticker);
  const found = existsSync(dir) ? readdirSync(dir).filter((n) => existsSync(join(dir, n, "screen.json"))).sort() : [];
  if (!found.length) throw new Fault(`no capture of ${ticker} under ${captures}`);
  return join(dir, found.at(-1));
}

export function trimCapture({ from, stock, projectionOn = PROJECTION_ON }) {
  const body = readFileSync(join(from, "admission.ndjson"), "utf8");
  const screenText = readFileSync(join(from, "screen.json"), "utf8");
  return trim({ body, screen: JSON.parse(screenText), stock, projectionOn, hashes: { admission: sha256(body), screen: sha256(screenText) } });
}

/** What a record holds for the panel, for a log: which of the four it is and until when, never the price. */
export function saidOfProjection(p) {
  if (!p) return "switched off";
  if (!p.date) return "none";
  return `${p.split ? "a split" : "a price"}, until ${p.expiresAt}`;
}

export function main(argv, { log = console.log, stocks = DATED_STOCKS } = {}) {
  const { values: a } = parseArgs({
    args: argv,
    options: { ticker: { type: "string" }, captures: { type: "string", default: DEFAULT_CAPTURES }, capture: { type: "string" }, out: { type: "string", default: join(root, DEFAULT_DATA_DIR) } },
  });
  const stock = stockFor(a.ticker, stocks);
  if (!stock) throw new Fault(`--ticker must name a stock in src/analysis/stocks.mjs`);
  if (OFF.includes(stock.ticker)) throw new Fault(`${stock.ticker} is switched off (src/analysis/config.mjs)`);
  const from = a.capture ? resolve(a.capture) : newestCapture(resolve(a.captures), stock.ticker);
  const { record, refused, warnings } = trimCapture({ from, stock });
  const out = resolve(a.out);
  mkdirSync(out, { recursive: true });
  const file = join(out, `${stock.ticker}.json`);
  writeFileSync(file, JSON.stringify(record, null, 2) + "\n");
  log(`Wrote ${file}`);
  log(`As of ${record.asOfDisplay}. Projection: ${saidOfProjection(record.projection)}`);
  log(`Left out: ${leftOutSaid(record.leftOut)}`);
  const refusedFile = join(from, "refused.txt");
  rmSync(refusedFile, { force: true });
  if (refused.length) {
    writeFileSync(refusedFile, refused.map((r) => `${r.section}: ${r.why}\n    ${r.text}\n`).join("\n"));
    for (const r of refused) log(`Refused, ${r.section}: ${r.why}`);
    log(`The refused text is in ${refusedFile}`);
  }
  for (const w of warnings) log(`WARNING: ${w}`);
  return { record, refused, warnings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`Trim: ${saidOf(e)}`);
    process.exit(1);
  }
}

#!/usr/bin/env node
/**
 * Capture one stock's anonymous analysis. Each real run is paid work.
 *
 *   node scripts/analysis/capture.mjs --ticker JPM                  dry run: says what it would do and cost
 *   node scripts/analysis/capture.mjs --ticker JPM --confirm-paid   runs it, once
 *   node scripts/analysis/capture.mjs --record-price 0.25           the price the cap counts per capture, in dollars:
 *                                   0.25 first (60 captures, the most a month allows, then stay inside the cap),
 *                                   or the measured cost of a capture where that is higher
 *
 *   --start-ledger   once, before the first capture ever
 *   --retake         a person's second attempt inside six days (counted as spend)
 *   --captures <dir> raw captures and the ledger (default ~/.twiceover/analysis-captures; never inside a repository)
 *   --app <origin>   default https://app.twiceover.io      --chrome <path>      --headed
 *
 * Raw captures hold licensed data and never enter git (Security, 22 December). Run by a person or an approved
 * routine, never from a build, CI, deploy or Worker. It does not retry.
 *
 * What it prints and what it writes to the ledger is in our own words (Security's C1, stock-analyst-platform#4766).
 * What the app or the page said instead of an analysis is kept beside the raw captures, in failed.txt.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { OFF, SPEND_CAP_USD } from "../../src/analysis/config.mjs";
import { Fault, detailOf, saidOf } from "../../src/analysis/fault.mjs";
import { stockFor } from "../../src/analysis/stocks.mjs";
import { nyDate } from "../../src/analysis/time.mjs";
import { CHROME_DEFAULT, readAnalysis } from "./browser.mjs";
import { DATED_STOCKS } from "./dated-stocks.mjs";
import { append, mayCapture, monthSpend, readLedger, startLedger, withLock } from "./ledger.mjs";

export const DEFAULT_CAPTURES = join(homedir(), ".twiceover", "analysis-captures");
export const PRODUCTION = "https://app.twiceover.io";

export const sha256 = (s) => `sha256:${createHash("sha256").update(s).digest("hex")}`;

/** True if `dir` or anything above it is a git work tree, where a raw capture could be committed. */
export function insideGit(dir, exists = existsSync) {
  for (let at = resolve(dir); ; at = dirname(at)) {
    if (exists(join(at, ".git"))) return true;
    if (at === dirname(at)) return false;
  }
}

/** The reason this process must not capture, or null. */
export function refusedEnvironment(env) {
  const set = ["CI", "GITHUB_ACTIONS", "WORKERS_CI", "CF_PAGES"].find((k) => env[k] && env[k] !== "false");
  return set ? `${set} is set. Captures are never run from a build, CI, deploy or Worker (ADR 1201).` : null;
}

/** The raw capture's files. `pageError` is said in our words, as everywhere; the page's own stand beside it, here alone. */
export function keepCapture(out, { ticker, at, got }) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "admission.ndjson"), got.body);
  const pageError = got.pageError && saidOf(got.pageError);
  const screen = { ticker, capturedAt: at, url: got.url, build: got.build, page: got.page, sections: got.sections, outlook: got.outlook, pageError, ...(pageError ? { pageErrorDetail: detailOf(got.pageError) } : {}) };
  writeFileSync(join(out, "screen.json"), JSON.stringify(screen, null, 1) + "\n");
  return pageError;
}

/** What came instead of an analysis, kept for a person to read. Never throws: the reason itself is still to be told. */
function keepFailure(out, e) {
  const detail = detailOf(e);
  if (!detail) return "";
  const file = join(out, "failed.txt");
  try {
    mkdirSync(out, { recursive: true });
    writeFileSync(file, detail);
    return `. What came instead is in ${file}`;
  } catch (e2) {
    return `. What came instead could not be kept (${saidOf(e2)})`;
  }
}

export async function main(argv, { env = process.env, now = () => new Date(), read = readAnalysis, log = console.log, stocks = DATED_STOCKS } = {}) {
  const { values: a } = parseArgs({
    args: argv,
    options: {
      ticker: { type: "string" },
      captures: { type: "string", default: DEFAULT_CAPTURES },
      app: { type: "string", default: PRODUCTION },
      chrome: { type: "string", default: CHROME_DEFAULT },
      headed: { type: "boolean", default: false },
      "confirm-paid": { type: "boolean", default: false },
      "start-ledger": { type: "boolean", default: false },
      retake: { type: "boolean", default: false },
      "record-price": { type: "string" },
    },
  });
  const refused = refusedEnvironment(env);
  if (refused) throw new Fault(refused);
  const dir = resolve(a.captures);
  if (insideGit(dir)) throw new Fault(`${dir} is inside a git repository. Raw captures never enter git; choose a folder outside every repository.`);
  mkdirSync(dir, { recursive: true });
  if (a["start-ledger"]) {
    startLedger(dir, now());
    log(`Started the spend ledger in ${dir}.`);
  }

  if (a["record-price"] !== undefined) {
    const usd = Number(a["record-price"]);
    if (!Number.isFinite(usd) || usd <= 0 || usd > SPEND_CAP_USD) throw new Fault(`--record-price takes dollars per capture, above 0: got "${a["record-price"]}"`);
    await withLock(dir, () => {
      readLedger(dir);
      append(dir, { type: "price", at: now().toISOString(), usd });
    });
    const perWeek = Math.floor(SPEND_CAP_USD / (usd * (31 / 7)));
    log(`Recorded $${usd} per capture. Under $${SPEND_CAP_USD} a month: ${perWeek} pages refreshed weekly (of ${DATED_STOCKS.length}).`);
    return;
  }

  if (!a.ticker) return;
  const stock = stockFor(a.ticker, stocks);
  if (!stock) throw new Fault(`${a.ticker} is not one of the stocks in src/analysis/stocks.mjs`);
  if (OFF.includes(stock.ticker)) throw new Fault(`${stock.ticker} is switched off (src/analysis/config.mjs); a refresh does not override that`);
  // Refused before anything is counted: the trim could not use an analysis made now.
  const today = nyDate(now());
  if (stock.next.announced && today >= stock.next.date) throw new Fault(`${stock.ticker}'s report date, ${stock.next.date}, has come and that report is not in src/data/report-moves yet: capture once it is`);
  if (today <= stock.last.date) throw new Fault(`${stock.ticker} reported on ${stock.last.date}: an analysis made that day shows no projection, so capture from the next day`);

  await withLock(dir, async () => {
    const may = mayCapture(readLedger(dir), stock.ticker, now(), { retake: a.retake });
    if (!may.ok) throw new Fault(may.reason);
    if (!a["confirm-paid"]) {
      log(`Dry run. ${stock.ticker}: $${may.spend.usd} spent this month; this capture would make it $${may.after} of $${SPEND_CAP_USD}. Add --confirm-paid to run it.`);
      return;
    }
    const at = now().toISOString();
    append(dir, { type: "attempt", at, ticker: stock.ticker, app: a.app });
    const out = join(dir, stock.ticker, at.replace(/[:.]/g, "-"));
    let pageError;
    try {
      const got = await read({ appOrigin: a.app, ticker: stock.ticker, chromePath: a.chrome, headed: a.headed });
      pageError = keepCapture(out, { ticker: stock.ticker, at, got });
    } catch (e) {
      // Nothing of `e` goes further than here: it may quote what was read.
      const error = saidOf(e);
      append(dir, { type: "result", at: now().toISOString(), ticker: stock.ticker, ok: false, error });
      throw new Fault(`${error}${keepFailure(out, e)}`);
    }
    append(dir, { type: "result", at: now().toISOString(), ticker: stock.ticker, ok: !pageError, ...(pageError ? { error: pageError } : {}) });
    log(`Captured ${stock.ticker} into ${out}`);
    if (pageError) log(`WARNING: the page text is incomplete (${pageError}). The response was kept; the trim will refuse it if a figure cannot be checked.`);
    const spend = monthSpend(readLedger(dir), now());
    log(`Spend this month: $${spend.usd} of $${SPEND_CAP_USD} (${spend.attempts} attempts at $${spend.price}).`);
    log(`Next, free: node scripts/analysis/trim.mjs --ticker ${stock.ticker}${a.captures === DEFAULT_CAPTURES ? "" : ` --captures ${dir}`}`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`Capture: ${saidOf(e)}`);
    process.exit(1);
  });
}

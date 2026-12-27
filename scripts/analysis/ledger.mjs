/**
 * The capture spend count and its hard stop (ADR 1201 decision 4). One append-only file beside the raw
 * captures, outside every repository. An attempt is written before the browser starts, so a crash, a refusal or a
 * timeout still counts: the money may have been spent.
 *
 * Fails closed: a missing, unreadable or half-written ledger refuses the run rather than restart the count.
 */
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAYS_BETWEEN_ATTEMPTS, SPEND_CAP_USD, UNMEASURED_CAPTURE_LIMIT, UNMEASURED_USD_PER_CAPTURE } from "../../src/analysis/config.mjs";
import { Fault } from "../../src/analysis/fault.mjs";

export const LEDGER_FILE = "ledger.jsonl";

export const ledgerPath = (dir) => join(dir, LEDGER_FILE);

/** Start a ledger. Done once, by hand: a tool that made one on its own would reset the count whenever a file went missing. */
export function startLedger(dir, now) {
  writeFileSync(ledgerPath(dir), JSON.stringify({ type: "start", at: now.toISOString() }) + "\n", { flag: "wx" });
}

/** @returns {object[]} every entry; throws if the file is missing or any line does not parse. */
export function readLedger(dir) {
  const path = ledgerPath(dir);
  if (!existsSync(path)) throw new Fault(`no spend ledger at ${path}. If this is the first capture ever, run with --start-ledger; if not, find the ledger: the month's spend is in it.`);
  const entries = readFileSync(path, "utf8").split("\n").filter(Boolean).map((line, i) => {
    try {
      return JSON.parse(line);
    } catch {
      throw new Fault(`${path} line ${i + 1} does not parse; repair it by hand before any capture`);
    }
  });
  if (entries[0]?.type !== "start") throw new Fault(`${path} does not begin with its start line; it was not read whole`);
  return entries;
}

export function append(dir, entry) {
  appendFileSync(ledgerPath(dir), JSON.stringify(entry) + "\n");
}

/** The latest measured price per capture, or null before one is recorded. */
export function measuredPrice(entries) {
  const e = entries.filter((x) => x.type === "price").at(-1);
  return e ? e.usd : null;
}

/** A calendar month in UTC, which is how the model vendor bills. */
const monthOf = (iso) => iso.slice(0, 7);

/** This month's spend: every attempt at the price in force (measured, else the high placeholder). */
export function monthSpend(entries, now) {
  const price = measuredPrice(entries) ?? UNMEASURED_USD_PER_CAPTURE;
  const attempts = entries.filter((e) => e.type === "attempt" && monthOf(e.at) === monthOf(now.toISOString())).length;
  return { attempts, price, usd: round(attempts * price) };
}

const round = (n) => Math.round(n * 100) / 100;

/**
 * @returns {{ ok: true, spend: object, after: number } | { ok: false, reason: string }}
 */
export function mayCapture(entries, ticker, now, { retake = false } = {}) {
  const spend = monthSpend(entries, now);
  const after = round(spend.usd + spend.price);
  if (after > SPEND_CAP_USD) {
    return { ok: false, reason: `skipped: $${spend.usd} spent this month, and the next capture ($${spend.price}) would pass the $${SPEND_CAP_USD} cap. The page keeps its date.` };
  }
  const attempts = entries.filter((e) => e.type === "attempt");
  if (measuredPrice(entries) === null && attempts.length >= UNMEASURED_CAPTURE_LIMIT) {
    return { ok: false, reason: `${attempts.length} captures have run and no price is recorded. Read what they cost, then run: node scripts/analysis/capture.mjs --record-price <usd per capture>` };
  }
  const last = attempts.filter((e) => e.ticker === ticker).at(-1);
  if (last && !retake && now - Date.parse(last.at) < DAYS_BETWEEN_ATTEMPTS * 86_400_000) {
    return { ok: false, reason: `${ticker} was already attempted on ${last.at}. One attempt per stock, no automatic retry. A person may add --retake; it is counted as spend.` };
  }
  return { ok: true, spend, after };
}

/** One capture at a time: two processes would each read the same count and both pass the cap. */
export function withLock(dir, fn) {
  const lock = join(dir, "ledger.lock");
  let fd;
  try {
    fd = openSync(lock, "wx");
  } catch {
    throw new Fault(`${lock} exists: another capture is running, or one died. Check, then delete the file.`);
  }
  const release = () => {
    closeSync(fd);
    rmSync(lock, { force: true });
  };
  return Promise.resolve().then(fn).finally(release);
}

/**
 * wheel — the math behind the "Wheel strategy calculator" (definition.md beside this file; blog-playables.md §2 row 7,
 * with the PM's wording of 2026-12-15).
 *
 * One contract, 100 shares. Puts are sold at one strike and one premium until the last of them is assigned (or none
 * is), then calls at one strike and one premium until the last is exercised (or none is, and the shares are still
 * held at a price the reader types). Every price is held as whole cents a share, and because a contract is 100
 * shares, cents a share are dollars a contract: every figure is an exact whole number of dollars, nothing is rounded
 * after the inputs.
 *
 * Pure functions, no DOM and no clock: the build imports this to print the page's opening state and the block script
 * (client.mjs) imports it to recompute on input, so both print the same numbers. Wording is in wheel-view.mjs.
 */

import { readNumber } from "../_kit/number-input.mjs";

/** The three paths, in the order the page shows them. */
export const PATHS = Object.freeze([
  Object.freeze({ id: "never", label: "Never assigned" }),
  Object.freeze({ id: "called", label: "Called away" }),
  Object.freeze({ id: "holding", label: "Still holding" }),
]);

/** Which inputs each path reads (definition: "An input that the picked path does not use is neither read nor checked"). */
export const FIELDS_FOR = Object.freeze({
  never: Object.freeze(["putStrike", "putPremium", "puts"]),
  called: Object.freeze(["putStrike", "putPremium", "puts", "callStrike", "callPremium", "calls"]),
  holding: Object.freeze(["putStrike", "putPremium", "puts", "callStrike", "callPremium", "calls", "stockEnd"]),
});

/** The opening state (definition.md). */
export const EXAMPLE = Object.freeze({
  path: "holding",
  putStrike: 50,
  putPremium: 1,
  puts: 3,
  callStrike: 51,
  callPremium: 0.75,
  calls: 4,
  stockEnd: 45,
});

export const MAX_PRICE = 100000;
export const MAX_COUNT = 52;

/** A comma and exactly three digits reads as a thousands separator, which the shared reader refuses (blog-handoff.md §5). */
export const COMMA_MESSAGE = "Type it without a comma, like 1250.";
const THOUSANDS = /,\d{3}$/;

export const MESSAGES = Object.freeze({
  strike: "Type a price above $0 and up to $100,000.",
  putPremium: "Type a premium above $0 and below the put strike.",
  callPremium: "Type a premium above $0 and up to $100,000.",
  count: "Type a whole number from 1 to 52.",
  stockEnd: "Type a price from $0 up to $100,000.",
});

/** A typed price as whole cents, half up. Trimming to 12 significant digits keeps 1.005 (binary 1.00499…) at 101. */
export const centsOf = (x) => Math.round(Number((x * 100).toPrecision(12)));

const inPrice = (c) => Number.isFinite(c) && c > 0 && c <= MAX_PRICE * 100;
const isCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_COUNT;

/**
 * Which of the path's boxes are bad. Values are numbers as read (NaN for a refused text). A bad put strike is never
 * the yardstick for the put premium: the premium is then checked against its own range only.
 * @returns {{ok: boolean, errors: Record<string, string>}}
 */
export function validateWheel(raw) {
  const path = raw.path;
  if (!Object.hasOwn(FIELDS_FOR, path)) throw new Error(`unknown path "${path}"`);
  const used = FIELDS_FOR[path];
  const errors = {};
  const kp = centsOf(raw.putStrike);
  const strikeOk = inPrice(kp);
  if (!strikeOk) errors.putStrike = MESSAGES.strike;
  const pp = centsOf(raw.putPremium);
  if (!(inPrice(pp) && (!strikeOk || pp < kp))) errors.putPremium = MESSAGES.putPremium;
  if (!isCount(raw.puts)) errors.puts = MESSAGES.count;
  if (used.includes("callStrike") && !inPrice(centsOf(raw.callStrike))) errors.callStrike = MESSAGES.strike;
  if (used.includes("callPremium") && !inPrice(centsOf(raw.callPremium))) errors.callPremium = MESSAGES.callPremium;
  if (used.includes("calls") && !isCount(raw.calls)) errors.calls = MESSAGES.count;
  if (used.includes("stockEnd")) {
    const s = centsOf(raw.stockEnd);
    if (!(Number.isFinite(s) && s >= 0 && s <= MAX_PRICE * 100)) errors.stockEnd = MESSAGES.stockEnd;
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

/**
 * The wheel's cash flows. All money is in whole dollars a contract, which is cents a share.
 * @param {{path: string, putStrike: number, putPremium: number, puts: number, callStrike?: number, callPremium?: number, calls?: number, stockEnd?: number}} raw
 */
export function runWheel(raw) {
  const check = validateWheel(raw);
  if (!check.ok) return { ok: false, errors: check.errors };
  const path = raw.path;
  const assigned = path !== "never";
  const kp = centsOf(raw.putStrike);
  const pp = centsOf(raw.putPremium);
  const kc = assigned ? centsOf(raw.callStrike) : null;
  const pc = assigned ? centsOf(raw.callPremium) : null;
  const calls = assigned ? raw.calls : 0;
  const stockEnd = path === "holding" ? centsOf(raw.stockEnd) : null;

  const putPremium = raw.puts * pp;
  const callPremium = assigned ? calls * pc : 0;
  const premium = putPremium + callPremium;
  const stock = path === "called" ? kc - kp : path === "holding" ? stockEnd - kp : 0;
  return {
    ok: true,
    path,
    inputs: { putStrikeC: kp, putPremiumC: pp, puts: raw.puts, callStrikeC: kc, callPremiumC: pc, calls, stockEndC: stockEnd },
    putPremium,
    callPremium,
    premium,
    cycles: raw.puts + calls,
    stock,
    net: premium + stock,
    cashPerPut: kp,
    /** cents a share; null off path 3, and null when the premium covers the whole strike */
    breakEvenC: path === "holding" && kp - premium > 0 ? kp - premium : null,
  };
}

/** The rule that picks the why sentence (definition: "The why sentence, chosen by rule"). */
export function whyKey(r) {
  if (r.path === "never") return "never";
  if (r.path === "called") return r.stock > 0 ? "called-up" : r.stock === 0 ? "called-flat" : "called-down";
  if (r.stock > 0) return "holding-up";
  if (r.stock === 0) return "holding-flat";
  const fall = -r.stock;
  return fall > r.premium ? "holding-fall-bigger" : fall === r.premium ? "holding-fall-equal" : "holding-fall-covered";
}

/**
 * The page's one entry point from typed text: reads the boxes the path uses with the shared reader, runs the wheel,
 * and swaps in the comma message for a box refused for a thousands separator. Unused boxes are never read.
 * @param {string} path
 * @param {Record<string, string>} texts what the reader typed, by field
 */
export function readWheel(path, texts) {
  if (!Object.hasOwn(FIELDS_FOR, path)) throw new Error(`unknown path "${path}"`);
  const raw = { path };
  for (const k of FIELDS_FOR[path]) raw[k] = readNumber(texts[k] ?? "");
  const r = runWheel(raw);
  if (r.ok) return r;
  const errors = { ...r.errors };
  for (const k of Object.keys(errors)) if (THOUSANDS.test(String(texts[k] ?? "").trim())) errors[k] = COMMA_MESSAGE;
  return { ok: false, errors };
}

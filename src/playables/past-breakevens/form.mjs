/**
 * The form of "Has it moved past your breakevens after earnings?" (definition.md): its boxes for each kind of trade, what a
 * typed box is worth and the message under a bad one. The count itself is ../../report-count/count.mjs; nothing here
 * counts. Pure: no clock and no page.
 */
import { KINDS, countPastMoves } from "../../report-count/count.mjs";
import { isDay } from "../../analysis/time.mjs";
import { readNumber } from "../_kit/number-input.mjs";

const PAID = "You paid, per share";
const COLLECTED = "You collected, per share";
const OTHER_STRIKE = "The other strike does not move the breakeven.";

/** Each kind's name, the label of each strike asked for, the label of its price, and the line under the boxes. */
export const TRADES = Object.freeze({
  "long-call": { name: "Long call", strikes: ["Strike"], net: PAID, help: "" },
  "long-put": { name: "Long put", strikes: ["Strike"], net: PAID, help: "" },
  "call-debit": { name: "Call debit spread", strikes: ["Strike you bought"], net: PAID, help: OTHER_STRIKE },
  "call-credit": { name: "Call credit spread", strikes: ["Strike you sold"], net: COLLECTED, help: OTHER_STRIKE },
  "put-debit": { name: "Put debit spread", strikes: ["Strike you bought"], net: PAID, help: OTHER_STRIKE },
  "put-credit": { name: "Put credit spread", strikes: ["Strike you sold"], net: COLLECTED, help: OTHER_STRIKE },
  straddle: { name: "Long straddle", strikes: ["Strike"], net: PAID, help: "" },
  condor: { name: "Iron condor", strikes: ["Put you sold", "Call you sold"], net: COLLECTED, help: "The two strikes you bought do not move the breakevens." },
});

export const BOXES = Object.freeze(["price", "expires", "k1", "k2", "net"]);

export const MESSAGES = Object.freeze({
  low: "Type a price above 0.",
  comma: "Type it without a comma, like 1250.",
  high: "Type a price up to 1,000,000.",
  order: "The call strike is below the put strike.",
  past: "This date has passed.",
  perShare: "Type the price for one share, like 1.50.",
  noBreakeven: "This leaves no breakeven. Check the price.",
});

const micro = (v) => Math.round(v * 1_000_000);

/** One price box: null when empty, else its number or its message. */
function readPrice(text) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const value = readNumber(t);
  if (Number.isNaN(value)) return { message: /,\d{3}$/.test(t) ? MESSAGES.comma : MESSAGES.low };
  if (value < 0.01) return { message: MESSAGES.low };
  return value > 1_000_000 ? { message: MESSAGES.high } : { value };
}

/** A date box gives "" until all of it is picked, and a year being typed passes through 0002 and 0020 on its way. */
const readDate = (text) => (isDay(text) && text >= "2000" ? text : null);

/**
 * @param {{ kind: string, price: string, expires: string, k1: string, k2?: string, net: string }} form the boxes as typed
 * @returns {{ messages: Record<string, string>, trade: object | null, result: object | null }} a message for each bad
 *   box; `trade` and `result` (the shared count's answer) only when every box shown is filled and good
 */
export function readForm(form, { stock, today }) {
  const kind = KINDS[form.kind];
  const names = ["price", "k1", ...(kind.strikes === 2 ? ["k2"] : []), "net"];
  const read = Object.fromEntries(names.map((name) => [name, readPrice(form[name])]));
  const messages = {};
  for (const name of names) if (read[name]?.message) messages[name] = read[name].message;
  const { price, k1, k2, net } = Object.fromEntries(names.map((name) => [name, read[name]?.value]));

  const expires = readDate(form.expires);
  if (expires && expires < today) messages.expires = MESSAGES.past;
  if (k1 !== undefined && k2 !== undefined && k1 > k2) messages.k2 = MESSAGES.order;
  if (net !== undefined) {
    if (price !== undefined && micro(net) >= micro(price)) messages.net = MESSAGES.perShare;
    else if (k1 !== undefined && kind.breakevens([micro(k1), micro(k2 ?? k1)], micro(net)).some((b) => Math.round(b / 10_000) <= 0)) messages.net = MESSAGES.noBreakeven;
  }

  if (!expires || names.some((name) => !read[name]) || Object.keys(messages).length) return { messages, trade: null, result: null };
  const trade = { kind: form.kind, strikes: kind.strikes === 2 ? [k1, k2] : [k1], net, price, expires };
  return { messages, trade, result: countPastMoves({ stock, today, price, trade, expiration: expires }) };
}

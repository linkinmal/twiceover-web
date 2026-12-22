/**
 * When a row of the book is public (stock-analyst-platform#4707, ADR 1195 Amendment 1). Shared by the data
 * file's contract, the page, the copy step and the book lane, so they cannot disagree. No dependency: the lane
 * installs nothing.
 *
 * By default a row joins the public record ten trading days after its fill. One switch changes that:
 * `sameDayFrom`, a day in Growth's ledger (stock-analyst-platform ai-team/growth/book/ledger.json), which the
 * copy step writes into src/data/book.json from that day on. From it, a row is public on the day of its fill
 * from 16:00 New York, half days too, and the rows still waiting are public that day. `sameDayUntil`, if ever
 * set, puts rows filled from that day back on ten days and takes nothing shown away.
 *
 * The same rule is written in stock-analyst-platform ai-team/growth/tools/book-desk.mjs (`publicDay`,
 * `isPublic`).
 */
import { addTradingDays, isIsoDay, newYorkDay } from "./trading-days.mjs";

/** The delay with no switch, in trading days after the fill. */
export const DELAY_TRADING_DAYS = 10;
/** The hour in New York from which a same-day row is public. */
const PUBLIC_HOUR = 16;

/** The New York day at instant `now`, and whether 16:00 has passed there. */
export function newYorkMoment(now) {
  const day = newYorkDay(now);
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(now));
  return { day, afterClose: Number(hour) >= PUBLIC_HOUR };
}

/** A bare day is that day before its close: the reading that shows less. */
export const moment = (at) => (typeof at === "string" ? { day: at, afterClose: false } : at);

/** What is wrong with a switch; empty when it reads. A value that is not a day is never read as unset. */
export function switchProblems({ sameDayFrom: from, sameDayUntil: until }) {
  const bad = [from, until].filter((d) => d != null && !isIsoDay(d));
  if (bad.length) return [`sameDayFrom and sameDayUntil are YYYY-MM-DD days, not ${bad.map((d) => JSON.stringify(d)).join(", ")}`];
  return until != null && !(from != null && from <= until) ? ["sameDayUntil needs a sameDayFrom on or before it"] : [];
}

/** Whether a row filled on `filled` is under the same-day rule. */
export const isSameDayFill = (filled, { sameDayFrom: from, sameDayUntil: until } = {}) => from != null && filled >= from && !(until != null && filled >= until);

/** Whether the same-day rule is the one in force for a fill made on `day`, and so what the page says of itself. */
export const sameDayOn = (sw, day) => isSameDayFill(day, sw);

/** The day a row filled on `filled` joins the public record. */
export function dueDate(filled, { sameDayFrom: from, sameDayUntil: until } = {}) {
  const ten = addTradingDays(filled, DELAY_TRADING_DAYS);
  if (from == null || (until != null && filled >= until)) return ten;
  const day = filled >= from ? filled : from;
  return day < ten ? day : ten;
}

/** Whether a row filled on `filled` is public at `at`. On its own fill day, only from 16:00 New York. */
export function isDue(filled, at, sw = {}) {
  const now = moment(at);
  const day = dueDate(filled, sw);
  return day === now.day ? day !== filled || now.afterClose : day < now.day;
}

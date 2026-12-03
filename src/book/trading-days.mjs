/**
 * Trading days for the book's public record (stock-analyst-platform#4707).
 *
 * A row of the book joins the public record ten trading days after its fill. That count needs the
 * exchange calendar, so it is written out here: weekends, and the days the NYSE is closed for a full
 * session. A half day is a trading day.
 *
 * The calendar ends on CALENDAR_END. A date past it throws instead of guessing, so the page stops
 * building rather than showing a row a day early. Extending it is one line per year, from the
 * exchange's published holiday list.
 */

/** NYSE full-day closures, 2026-12-02 (the record opened) through CALENDAR_END. */
export const NYSE_CLOSED = Object.freeze(
  new Set([
    "2026-12-25",
    // 2027
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
    "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
    // 2028 (1 January 2028 is a Saturday and is not observed)
    "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19",
    "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
  ]),
);

export const CALENDAR_START = "2026-12-01";
export const CALENDAR_END = "2028-12-31";

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether `s` is a real calendar day written YYYY-MM-DD. */
export function isIsoDay(s) {
  if (typeof s !== "string") return false;
  const m = ISO_DAY.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === s;
}

function inCalendar(day) {
  if (!isIsoDay(day)) throw new Error(`not a YYYY-MM-DD day: ${JSON.stringify(day)}`);
  if (day < CALENDAR_START || day > CALENDAR_END) {
    throw new Error(`${day} is outside the trading calendar (${CALENDAR_START} to ${CALENDAR_END}); extend NYSE_CLOSED in src/book/trading-days.mjs`);
  }
}

/** Whether the exchange holds a session on `day`. */
export function isTradingDay(day) {
  inCalendar(day);
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !NYSE_CLOSED.has(day);
}

/** The day `n` trading days after `day` (n ≥ 1). The result is always a trading day. */
export function addTradingDays(day, n) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`n must be a positive integer, not ${n}`);
  inCalendar(day);
  const d = new Date(`${day}T12:00:00Z`);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const s = d.toISOString().slice(0, 10);
    if (isTradingDay(s)) left--;
  }
  return d.toISOString().slice(0, 10);
}

/** The calendar day in New York at instant `now`, as YYYY-MM-DD. */
export function newYorkDay(now) {
  const t = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(t.getTime())) throw new Error("the build clock is not a valid time");
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

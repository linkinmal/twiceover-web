/** Dates as the market reads them: America/New_York. Pure; no clock is read here. */
const NY = "America/New_York";

/** @param {string|Date} instant @returns {string} the New York calendar date, YYYY-MM-DD */
export function nyDate(instant) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
}

const nyHour = (d) => new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "2-digit", hourCycle: "h23" }).format(d);

/** @param {string|Date} instant @returns {number} minutes past midnight in New York */
export function nyMinutes(instant) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return get("hour") * 60 + get("minute");
}

export function isDay(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  // A month or a day out of range is no date at all, and toISOString throws on one; 30 February rolls over.
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

/** @param {string} day YYYY-MM-DD @returns {string} the UTC instant of 00:00 New York on that day */
export function etMidnight(day) {
  if (!isDay(day)) throw new Error(`not a date: ${day}`);
  // New York is 4 or 5 hours behind UTC, and its clocks change at 02:00, so midnight always exists once.
  for (const hours of ["04", "05"]) {
    const d = new Date(`${day}T${hours}:00:00Z`);
    if (nyDate(d) === day && nyHour(d) === "00") return d.toISOString();
  }
  throw new Error(`no New York midnight found for ${day}`);
}

export function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The day a source put on what it published. A stamp of exactly 00:00 UTC is a date with no time, and is that date: in
 * New York it would read as the evening before.
 *
 * @param {string} published an ISO instant @returns {string} YYYY-MM-DD
 */
export const sourceDay = (published) => (/^\d{4}-\d{2}-\d{2}T00:00(?::00(?:\.0+)?)?Z$/.test(published) ? published.slice(0, 10) : nyDate(published));

/** "Jan 4, 2027, 14:12 ET", the form the app's Outlook prints its own time in. */
export function etStamp(instant) {
  const d = new Date(instant);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: NY, day: "numeric", month: "short", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${date}, ${time} ET`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "27 Jan 2027" from "2027-01-27". */
export function dayLabel(day) {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * Which of the example's dated figures the home page shows on a given day (stock-analyst-platform#4746,
 * ADR 1211 Decision 3). A projection leaves by itself, with the morning build, before its date arrives: nobody
 * has to edit or merge anything on the day. The read file is never changed for that.
 *
 * Pure: no clock and no file. `site-fixture.mjs` passes the build's day, `ci/check-example-date.mjs` today.
 */
import { addDays, isDay, nyDate } from "../analysis/time.mjs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;

/** A projection leaves the day before the date it ends on, so a late or missed build still shows none that has
 *  arrived. */
export const LEAVES_DAYS_BEFORE = 1;

/** The day a projection for `ends` leaves the page. */
export const leavesOn = (ends) => addDays(ends, -LEAVES_DAYS_BEFORE);

/** The build's day in New York, or `EXAMPLE_DAY` for a preview or a test (scripts/deploy.sh refuses it). */
export function buildDay(env, now = new Date()) {
  const raw = env.EXAMPLE_DAY;
  if (!raw) return nyDate(now);
  if (!isDay(raw)) throw new Error(`EXAMPLE_DAY is not a date: ${JSON.stringify(raw)}`);
  return raw;
}

/**
 * The read's projections and option ranges as the page shows them on `day`. One the day has reached is absent
 * from the list, which is not the same as one listed with a null price (withheld). The 3-month price is the
 * picture: with it every other price leaves (stock-analyst-platform#4727). The options ranges are the market's
 * dates, not ours, and each leaves on its own.
 */
export function shownOn(read, day) {
  const ahead = (h) => day < leavesOn(h.ends);
  const main = read.outlook.horizons.find((h) => h.horizon === "mid");
  const shows = (h) => ahead(h) && (!main || ahead(main));
  return {
    horizons: read.outlook.horizons.filter(shows),
    cone: read.options.cone.filter(ahead),
    /** The projections that have left, in the read's order. */
    gone: read.outlook.horizons.filter((h) => !shows(h)),
  };
}

/** The third Friday of the month `monthsOut` after `iso`'s month. */
export function thirdFridayAfter(iso, monthsOut) {
  const first = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + monthsOut, 1));
  const toFriday = (5 - first.getUTCDay() + 7) % 7;
  return new Date(first.getTime() + (toFriday + 14) * DAY_MS).toISOString().slice(0, 10);
}

/** The made-up position expires on the third-Friday monthly about three months after the read. */
export const spreadExpiry = (read) => thirdFridayAfter(nyDate(read.readAsOf), 3);

/** `Jan 29, 2027`, the form the read writes an expiry in, as `2027-01-29`; null when it is not that form. */
export function isoFromWords(words) {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(words ?? "");
  const month = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  if (!month) return null;
  const iso = `${m[3]}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return isDay(iso) ? iso : null;
}

/**
 * Every date still ahead of the read that the page states on `day`. `iso` is null where the file does not
 * state one, so a check cannot pass by being empty.
 *
 * @returns {{ what: string, iso: string | null, leaves: string | null }[]} `leaves` is set where the build
 *   takes the figure off by itself.
 */
export function datesShown(read, day) {
  const { horizons, cone } = shownOn(read, day);
  const own = (what, h) => ({ what, iso: h.ends, leaves: leavesOn(h.ends) });
  return [
    ...horizons.map((h) => own(`the $${h.price} projection`, h)),
    ...cone.map((h) => own(`the ±${h.pct}% options range`, h)),
    { what: "the implied move on the Earnings card", iso: isoFromWords(read.earnings?.throughExpiry), leaves: null },
    { what: "the made-up position's expiry", iso: read.readAsOf ? spreadExpiry(read) : null, leaves: null },
  ];
}

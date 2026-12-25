/**
 * The app's price sum, so that a move here and the app's cannot differ in the last place: whole numbers at eight
 * places with its rounding at each step, and a half going away from zero (twiceover-app: tiingo-prices.ts,
 * report-closes.ts, postReportMove). A copy of stock-analyst-platform's tools/market-data/series.mjs, only what a move
 * needs. A change to one is a change to the other. A run of site-data.yml with `recheck` shows whether this one still
 * gives the moves held.
 */
import { Refusal } from "./tiingo.mjs";

const ONE = 100_000_000n;
const CENT = 1_000_000n;
const fixed = (n) => BigInt(Math.round(n * 1e8));
const divide = (a, b) => (a < 0n ? -divide(-a, b) : (2n * a + b) / (2n * b)); // b above zero

/** Each session's close on the newest bar's share basis: every later split divided out, no dividend added back. */
export function rebase(bars) {
  const days = Object.keys(bars).sort();
  const at = {};
  let later = ONE;
  for (const day of days.toReversed()) {
    const factor = fixed(bars[day].splitFactor);
    at[day] = { close: divide(fixed(bars[day].close) * ONE, later), factor };
    later = divide(later * factor, ONE);
  }
  return { days, at };
}

/**
 * The day of a split that is reported and not in the prices, if there is one: the change over that session is then at
 * least halfway to the whole split. The app shows no figure for such a stock.
 */
export const unshownSplit = ({ days, at }) =>
  days.find((day, i) => {
    const { factor, close: b } = at[day];
    if (!i || factor === ONE) return false;
    const a = at[days[i - 1]].close;
    const whole = factor > ONE ? factor : divide(ONE * ONE, factor);
    return divide((a > b ? a : b) * ONE, a > b ? b : a) >= divide(ONE + whole, 2n);
  });

/**
 * Percent to one place, each close taken to the cent: the change to six places of a fraction, then to one place of a
 * percent.
 */
export function move(from, to) {
  const a = divide(from, CENT);
  const b = divide(to, CENT);
  if (!a) throw new Refusal("a close under half a cent cannot be measured from");
  return Number(divide(divide(divide((b - a) * ONE, a), 100n), 1000n)) / 10;
}

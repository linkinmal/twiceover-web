/**
 * What twiceover.io/potato shows at a New York moment (stock-analyst-platform#4776): the one place that turns the
 * book's data file into the page's figures, so every way the page could say something untrue is a test on one
 * function. Pure: the page passes the build's own clock.
 */
import { isDue, sameDayOn } from "../book/rule.mjs";
import { addTradingDays } from "../book/trading-days.mjs";
import { headline, lastThree, stateOf } from "./words.mjs";

/** A score is told as today's until this many trading days after its own day; past it the headline names its day. */
const FRESH_TRADING_DAYS = 2;

/**
 * @param {object} book  the parsed data file (src/book/record.mjs parseBook)
 * @param {{day: string, afterClose: boolean}} now  the New York moment
 */
export function view(book, now) {
  const s = book.score?.at(-1);
  const state = stateOf(book.score);
  const old = !!s && now.day > addTradingDays(s.date, FRESH_TRADING_DAYS);
  // Only rows public at this moment, whatever the file holds: the same test /book draws by.
  const three = lastThree(book.rows.filter((r) => isDue(r.date, now, book)));
  return {
    opened: book.opened,
    s,
    state,
    old,
    title: headline(state, s?.date, old),
    // The words speak of three, so with fewer the section is left out.
    three: three.length === 3 ? three : null,
    // The ten-day rule is in force, so trades have closed that this page cannot show yet.
    delayed: !sameDayOn(book, now.day),
  };
}

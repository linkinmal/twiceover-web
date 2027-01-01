// The fixed words of /book from the switch day (stock-analyst-platform#4707, ADR 1195 Amendment 1), as the
// Designer drew them and Growth approved (stock-analyst-platform ai-team/design/assets/book-4707-2026-12-22).
export const HEADLINE = "TwiceOver’s AI trades a real options portfolio. Every trade is public.";
export const SUB = "It reads TwiceOver’s analysis of a stock and picks the trade. We put real money on it. Losses included.";
export const TITLE = HEADLINE;
export const DESCRIPTION = "It reads TwiceOver’s analysis of a stock and picks the trade. We put real money on it. Every trade, losses included, with the score beside the S&P 500.";
export const QUESTION = "Can an AI beat the S&P 500 with options?";
/** Under the score: what it counts. */
export const SCORED = "Options trades only. Shares are listed, not scored.";

/** The day the way a stock's price is made changed (stock-analyst-platform#4794). Set on that day, to that day. */
export const ENGINE_DAY = "2027-01-02";
/** Under the heading of the trades that stand beside their analyses. `day` as the page prints it: "Jan 2". */
export const methodLine = (day) => `Since ${day}, our code works out a stock’s projected price from the evidence our AI judges. Earlier trades keep the price they were made on.`;

/** "How it works". `sameDay` is false only if the record has gone back to ten days (`sameDayUntil`). */
export const how = (sameDay) => [
  ["The AI reads the analysis", "One TwiceOver analysis of a stock, ending in a price and a date for where it goes."],
  ["It picks the trade", "Real money goes on it."],
  [sameDay ? "You see it after the close" : "You see it ten trading days later", "Win or lose. The score is one unit of every options trade since Dec 2, open ones at that day’s prices. Shares are listed, not scored."],
];

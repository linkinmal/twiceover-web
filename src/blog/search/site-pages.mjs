/**
 * site-pages — the few site pages the blog's search offers (the PM's R9 ruling on #4725): a fixed list, at most 8 rows,
 * never a site search. A row shows when one of its phrases is in the query as whole words, and sits under any post that
 * matches. It links to a site page, never to /go/try, and it never names a stock.
 *
 * `u` is written here whole, tag included, from fixed literals: the bundle draws it as it draws a post's address and
 * holds no `utm_` text of its own (ADR 1197 Decision 7). The tag lets a press from search be counted (Growth's call).
 * `t` is shown, so the content gate scans it like built text. `w` is matched and never shown.
 * The labels are provisional, put to the Designer on #4725.
 */
const TAG = "?utm_source=blog&utm_medium=search";

export const SITE_PAGES = Object.freeze([
  { u: `/how-our-analysis-works${TAG}`, t: "How our analysis works", w: ["twiceover", "how it works", "analysis"] },
  { u: `/pricing${TAG}`, t: "Pricing", w: ["pricing", "plans", "subscription"] },
  { u: `/app${TAG}`, t: "The app", w: ["app", "ios", "iphone", "android"] },
  { u: `/your-portfolio${TAG}`, t: "Your portfolio", w: ["portfolio", "broker", "connect"] },
  { u: `/how-our-analysis-works${TAG}#s-large-options-trades`, t: "Large options trades", w: ["options flow", "unusual options", "unusual options activity", "options activity", "uoa"] },
  { u: `/how-our-analysis-works${TAG}#s-insiders`, t: "Insiders", w: ["insider", "insiders"] },
  { u: `/how-our-analysis-works${TAG}#s-technicals-and-levels`, t: "Key levels", w: ["key levels", "support resistance", "support", "resistance", "support and resistance", "fibonacci", "fib", "moving average", "rsi", "sma", "ema"] },
  { u: `/how-our-analysis-works${TAG}#s-projected-prices`, t: "Projected prices", w: ["outlook", "price target", "projection", "forecast", "price forecast", "projected prices"] },
]);

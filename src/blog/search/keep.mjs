/**
 * keep — dictionary words a trader means as the company, even with other words around them ("apple earnings"). The
 * plain-word sweep (`scripts/gen-plain-words.mjs`) leaves them off `plain`, so they still name their stock in a query
 * of several words. Growth owns this list (ADR 1197 Decision 5, R13); the PM's must-offer rows are pinned on it by the
 * fixed-query test. A word missing here costs a row the reader gets back with `$`; a word wrongly here offers a stock.
 */
export const KEEP = Object.freeze(
  "apple meta visa spy mu tesla nvidia google oracle intel amazon netflix disney nike boeing ford adobe palantir micron broadcom costco walmart chevron exxon pfizer merck shopify uber airbnb paypal starbucks salesforce qualcomm bac nee carr lin".split(" "),
);

/**
 * cue — word-tickers a trader means as the company right before "earnings" or "options" ("hood earnings", "plug
 * options"), though each is on `plain`. Only these: "post earnings", "next earnings", "good earnings" and "hot options"
 * stay the reader's words, not POST, NEXT, GOOD or a stock called Hot. The PM extends this list (#4725).
 */
export const CUE = Object.freeze("hood coin arm snow shop dis ba ge cat dash spot plug now gap snap target robinhood snowflake delta zoom alphabet intel".split(" "));

/**
 * topic — words on `plain` or `everyday` that are a subject of the blog ("theta", "kelly", "coin"), so in a query of
 * several words they find their posts on their own ("theta gang", "coin toss"). Every other such word finds posts
 * only beside a word off those lists, or "real estate" and "top gainers" would list an unrelated post (build
 * reference 7.3 R12, 2e63ee9cb). The Designer and Growth extend it as posts add subjects (#4725).
 */
export const TOPIC = Object.freeze("kelly gap block target alpha beta delta gamma theta vega dte coin path max fcf wti".split(" "));

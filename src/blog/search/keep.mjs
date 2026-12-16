/**
 * keep — dictionary words a trader means as the company, even with other words around them ("apple earnings"). The
 * plain-word sweep (`scripts/gen-plain-words.mjs`) leaves them off `plain`, so they still name their stock in a query
 * of several words. Growth owns this list (ADR 1197 Decision 5, R13); the PM's must-offer rows are pinned on it by the
 * fixed-query test. A word missing here costs a row the reader gets back with `$`; a word wrongly here offers a stock.
 */
export const KEEP = Object.freeze(
  "apple meta visa spy mu tesla nvidia google oracle intel amazon netflix disney nike boeing ford adobe palantir micron broadcom costco walmart chevron exxon pfizer merck shopify uber airbnb paypal starbucks salesforce qualcomm".split(" "),
);

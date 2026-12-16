/**
 * labels — the words a reader sees for the closed vocabularies (vocabulary.mjs). Subject names are
 * Growth's, from `ai-team/growth/blog-site-copy.md` section 5 (the earlier working names are the internal map in
 * `blog-subjects.md`); the lens names are the kit's pills. Build names are internal: no page prints them.
 */
import { BUILDS, LENSES, TOPICS } from "./vocabulary.mjs";
import { TOPIC_INTROS } from "./topic-intros.mjs";

export const TOPIC_LABELS = Object.freeze({
  "option-math": "How options are priced",
  "expiration-assignment": "Option expiration and assignment",
  "earnings": "Earnings",
  "company-events": "Mergers, acquisitions and spin-offs",
  "reading-the-document": "Reading SEC filings",
  "market-plumbing": "How markets work",
  "macro-fed": "The economy and the Fed",
  "policy-geopolitics": "Politics, policy and geopolitics",
  "other-markets": "Other markets that move stocks",
  "sectors-industry": "Sectors and industry data",
  "risk-sizing-behaviour": "Risk and position sizing",
  "levels-patterns": "Chart patterns, tested",
  "positioning-flow": "Who owns what",
  "number-in-the-headline": "Market stats, fact-checked",
  "how-to-read": "Reading charts and indicators",
});

/** One line under a topic page's heading; it is also its meta description. Growth's, `ai-team/growth/blog-site-copy.md` section 5. */
export const TOPIC_DESCRIPTIONS = Object.freeze({
  "option-math": 'Why a call option can lose money when the stock rises. One cause is a fall in implied volatility, which traders call IV crush.',
  "expiration-assignment": "Option expiration day and early assignment: what happens when an option's seller has to deliver.",
  "earnings": "How big a move the options market expected before a company's earnings report, and what the stock did after.",
  "company-events": 'Merger offers, in cash or in stock, and what the merger spread says about them.',
  "reading-the-document": 'How to read an 8-K, a late filing notice, an earnings release and other documents filed with the SEC.',
  "market-plumbing": 'Index rebalances, short trading days and market crashes: who has to trade, and how much stock changes hands.',
  "macro-fed": 'Fed meetings, inflation reports and the dot plot: what the Fed forecast, what bond yields point to and how past forecasts turned out.',
  "policy-geopolitics": 'Tariffs, wars and speeches, and what they did to company earnings and stock prices.',
  "other-markets": 'Markets outside stocks, such as oil, and what moves their prices.',
  "sectors-industry": 'The numbers one industry watches, such as the weekly oil inventory report, and what they measure.',
  "risk-sizing-behaviour": 'Position sizing and the Kelly criterion: how much of an account goes into one trade.',
  "levels-patterns": 'Support and resistance, gap fills and round numbers, checked against price history.',
  "positioning-flow": "What a fund's 13F filing shows about its stocks and options, and what it leaves out.",
  "number-in-the-headline": 'Market statistics from the news, recomputed from the original data.',
  "how-to-read": 'How to read the yield curve, and what it has signaled.',
});

/** The line under the index nameplate, and its blurb for page 2 on and the feed (`blog-site-copy.md` section 3). */
export const INDEX_BLURB = "What moved in the markets, why it moved, and the math under it.";
export const INDEX_DESCRIPTION = `${INDEX_BLURB} Some posts are games and tools you can try.`;

export const LENS_LABELS = Object.freeze({ concept: "Concept", actuality: "Actuality", history: "History" });

export const BUILD_LABELS = Object.freeze({
  playable: "Playable",
  "chart-led": "Chart-led",
  "picture-led": "Picture-led",
  "text-led": "Text-led",
});

/** Every closed value has a label and no label is for a value that does not exist. */
export function labelGaps() {
  const out = [];
  for (const [vocab, labels, name] of [[TOPICS, TOPIC_LABELS, "topic"], [TOPICS, TOPIC_DESCRIPTIONS, "topic description"], [TOPICS, TOPIC_INTROS, "topic intro"], [LENSES, LENS_LABELS, "lens"], [BUILDS, BUILD_LABELS, "build"]]) {
    for (const v of vocab) if (!(v in labels)) out.push(`${name} "${v}" has no label`);
    for (const k of Object.keys(labels)) if (!vocab.includes(k)) out.push(`${name} label "${k}" is not a value`);
  }
  return out;
}

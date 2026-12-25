/**
 * Whom a stock page credits, in the words and links the page prints. A record names each by its key alone: the
 * records live in a public repository of their own, which names no supplier (stock-analyst-platform ADR 1211).
 */
import { DATA_CREDIT, DATA_CREDIT_URL } from "../data-credit.mjs";
import { CC_BY, EDGAR_URL, WORLD_BANK_GEP } from "./links.mjs";

export const CREDITS = Object.freeze({
  prices: [{ text: DATA_CREDIT, href: DATA_CREDIT_URL }],
  filings: [{ text: "SEC EDGAR", href: EDGAR_URL }],
  "world-bank": [
    { text: "World Bank, Global Economic Prospects (processed by TwiceOver)", href: WORLD_BANK_GEP },
    { text: "CC BY 4.0", href: CC_BY },
  ],
  ai: [{ text: "TwiceOver AI synthesis", href: null }],
});

/** A record as a page draws it: its credits written out. */
export const withCredits = (record) => ({ ...record, credits: record.credits.flatMap((key) => CREDITS[key]) });

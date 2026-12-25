/**
 * The public stock pages (stock-analyst-platform#4594, ADR 1201): the switches and limits, each one line.
 */

/**
 * Release, page by page (PM, 22 December): the tickers that are live, added one at a time once QA has read the page.
 * Empty: no page, no index, no sitemap entry, no link from the site.
 */
export const ANALYSIS_LIVE = Object.freeze([]);

/**
 * The report moves block (PM, 22 December): the tickers whose page shows it, switched on one at a time once QA has
 * read the page with the block. A preview shows it for every stock in src/data/report-moves/reports.json.
 */
export const REPORT_MOVES_LIVE = Object.freeze([]);

/**
 * "Our projection". On (stock-analyst-platform#4594). Off: the evidence-only form, which drops the section from
 * every page at build whatever the records hold, and makes the next trim leave the projections out of them.
 */
export const PROJECTION_ON = true;

/** The per-stock off switch (Security P-4). A ticker listed here has no page, and a refresh cannot bring it back. */
export const OFF = Object.freeze([]);

/** The most the captures for these pages may cost in a calendar month, in dollars. */
export const SPEND_CAP_USD = 15;

/** Charged per capture until a measured price is recorded. Deliberately high: it only ever makes the cap stop sooner. */
export const UNMEASURED_USD_PER_CAPTURE = 1;

/** How many captures may run before a price is measured: the two that measure it (PM, 22 December). */
export const UNMEASURED_CAPTURE_LIMIT = 2;

/** One attempt per stock in this many days; the refresh is weekly. */
export const DAYS_BETWEEN_ATTEMPTS = 6;

/** A projection comes off this many days after its analysis without a refresh (ADR 1201 decision 3). */
export const PROJECTION_MAX_AGE_DAYS = 14;

/** Where the records of the `site-data` branch are put. A fixture build points elsewhere; a deploy refuses that (scripts/deploy.sh). */
export const DEFAULT_DATA_DIR = "./src/data/analysis";

/** @param {Record<string, string | undefined>} env */
export function analysisDataDir(env) {
  return env.ANALYSIS_DATA_DIR || DEFAULT_DATA_DIR;
}

/**
 * A preview build carries every record in the data, released or not, so the gates and QA read a page before it is live.
 * Pull-request builds set ANALYSIS_PREVIEW=1; scripts/deploy.sh refuses it.
 *
 * @param {Record<string, string | undefined>} env
 */
export function isPreview(env) {
  return env.ANALYSIS_PREVIEW === "1";
}

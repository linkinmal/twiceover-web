/**
 * The content gate's rules for the public stock pages (stock-analyst-platform#4594, ADR 1201), as pure
 * functions so each can be shown to fail. check-content.mjs runs them on the built site; the banned-term scan
 * and the disclaimer check reach these pages as they reach every other page.
 *
 * They hold whatever the page's layout is: no price where a search result or a share card would freeze it, no
 * script, a recall mark, only listed links, a crossing crawlers are told not to follow, and no page at all in
 * a release build while the pages are off.
 */
import { JSDOM } from "jsdom";
import { isAllowedLink, isReportSource } from "../src/analysis/links.mjs";
import { STOCKS } from "../src/analysis/stocks.mjs";
import { runHref } from "../worker/analysis.js";

const PAGE = /^analysis\/(?:([a-z]{1,6})\/)?index\.html$/;

export const isAnalysisRel = (rel) => rel === "analysis.html" || rel.startsWith("analysis/");

/** A sum of money as a page would print one. */
const PRICE = /\$\s?\d/;
/** The app's word for a stock. It goes where the projected price goes: in the panel, which comes off (ADR 1201 Amendment 3). */
const CALL = /\b(?:bullish|bearish|neutral)\b/i;

export function analysisPageFailures({ rel, html }) {
  const out = [];
  const fail = (why) => out.push(`[ANALYSIS] ${rel}: ${why}`);
  const match = PAGE.exec(rel);
  if (!match) return [`[ANALYSIS] ${rel}: not an address this site has under /analysis`];
  const doc = new JSDOM(html).window.document;
  const meta = (selector) => doc.querySelector(selector)?.getAttribute("content") ?? "";

  if (!/\bnoarchive\b/.test(meta('meta[name="robots"]'))) fail('missing <meta name="robots" content="noarchive">');
  for (const [name, value] of [
    ["title", doc.title],
    ["description", meta('meta[name="description"]')],
    ["og:title", meta('meta[property="og:title"]')],
    ["og:description", meta('meta[property="og:description"]')],
  ]) {
    if (PRICE.test(value)) fail(`a price in the ${name}: a search result would keep quoting it`);
    if (CALL.test(value)) fail(`the call's word in the ${name}: a search result would keep quoting it`);
  }
  // Our own words in the page: what a source wrote may use one of these for something else.
  for (const el of doc.querySelectorAll("main :is(h1, h2, h3, .jump, [aria-label], [alt])")) {
    if (!el.closest("#projection") && CALL.test(`${el.textContent} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("alt") ?? ""}`)) fail("the call's word outside the projection panel");
  }
  if (doc.querySelector("script, form, iframe, object, embed")) fail("a script, form or embed");
  if ([...doc.querySelectorAll("*")].some((el) => el.getAttributeNames().some((a) => a.startsWith("on")))) fail("an inline event handler");
  for (const name of ["data-until", "data-from", "data-age-since"]) {
    for (const el of doc.querySelectorAll(`[${name}]`)) if (Number.isNaN(Date.parse(el.getAttribute(name)))) fail(`${name}="${el.getAttribute(name)}" is not an instant`);
  }

  // The site's own header and footer are checked by the site's gates; the page's body is ours to hold here.
  const main = doc.querySelector("main");
  if (!main) return [...out, `[ANALYSIS] ${rel}: no <main>`];
  for (const a of main.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    const local = /^(?:\/(?!\/)|#)/.test(href);
    if (!local && !isAllowedLink(href) && !isReportSource(href)) fail(`a link outside the allow-list: ${href}`);
    if (href.startsWith("/go/") && !/\bnofollow\b/.test(a.getAttribute("rel") ?? "")) fail(`${href} is not rel="nofollow"`);
    if (href.startsWith("/go/try") && (a.getAttribute("data-run") !== match[1]?.toUpperCase() || href !== runHref(a.getAttribute("data-run")))) {
      fail(`the run link is not this page's own: ${href}`);
    }
  }
  if (match[1] && !main.querySelector("a[data-run]")) fail('no "Run it now" link');
  return out;
}

/**
 * The pages are built for a pull request's gates before they are live. Any other build that carries one that is
 * not released would publish it: `live` is ANALYSIS_LIVE's tickers, `event` GitHub's name for what started the run.
 */
export function darkFailures(pages, { live = [], event }) {
  if (event === "pull_request" || event === undefined) return [];
  const released = new Set(live.map((t) => `analysis/${t.toLowerCase()}/index.html`));
  if (live.length) released.add("analysis/index.html");
  return pages.filter((p) => isAnalysisRel(p.rel) && !released.has(p.rel)).map((p) => `[ANALYSIS] ${p.rel}: not released in ANALYSIS_LIVE, built in a run that can deploy (${event})`);
}

/** A released ticker with no page would publish nothing and say nothing: a mistyped name, or a record that is not in the data. */
export function missingFailures(pages, { live = [], off = [] }) {
  const built = new Set(pages.map((p) => p.rel));
  return live.filter((t) => !off.includes(t) && !built.has(`analysis/${t.toLowerCase()}/index.html`)).map((t) => `[ANALYSIS] ${t} is in ANALYSIS_LIVE and the build has no page for it`);
}

/**
 * The sentences each stock page may carry past the word scan, by the page's built path. They come from the reviewed
 * list and never from a record: a record is data, and one that cleared its own sentences could print "Buy now"
 * (Security, stock-analyst-platform#4767, S4).
 */
export const clearedByPage = (stocks = STOCKS) => Object.fromEntries(stocks.filter((s) => s.cleared?.length).map((s) => [`analysis/${s.ticker.toLowerCase()}/index.html`, s.cleared]));

export function analysisFailures(pages, { live, event, off } = {}) {
  return [...darkFailures(pages, { live, event }), ...missingFailures(pages, { live, off }), ...pages.filter((p) => isAnalysisRel(p.rel)).flatMap(analysisPageFailures)];
}

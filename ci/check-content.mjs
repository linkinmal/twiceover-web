#!/usr/bin/env node
/**
 * Content gate over the BUILT output (dist/), per #39 AC3/AC4 — the same
 * output-contract line as product output (spec P0.8 / P0.12). Run after `astro build`.
 *
 *   AC4 — the shared disclaimer (src/content/disclaimer.txt) appears verbatim
 *         (normalized whitespace) on EVERY built page.
 *   AC3 — no banned advice/directive terms in any page's rendered text, after
 *         stripping the disclaimer and a short, documented allowlist of negation
 *         phrases that come verbatim from the PM copy / GetTerms boilerplate.
 *   IN-APP — the /in-app/* legal pages the iOS app opens in its in-app browser
 *         (stock-analyst-platform#4033) link nowhere but their own anchors, mailto:
 *         and each other, and are noindex. A path from them to Pricing or Sign up
 *         is a purchase path outside Apple's IAP (ADR 1018 Decision 4).
 *   STRIP — the home page's "From the blog" titles leave the banned-term scan, by a marker honored on index.html only
 *         and only for a title that is a post's own heading; the phrase floor still reads them (ADR 1090 Amendment 3).
 *   CHARGE — no built page states a charge without "plus any applicable sales tax" (ADR 0453,
 *         stock-analyst-platform#3122).
 *   BADGE-CREDIT — any built page showing a store badge (its `data-store-badge` attribute, BADGE_MARKER) needs the trademark credit on the built Terms
 *         page (stock-analyst-platform#4597).
 *   TYPED — /potato is noindex, in no sitemap and linked from no page, nor is /free (stock-analyst-platform#4776).
 *   BLOG — posts under blog/<slug> leave the banned-word scan for a phrase floor; the blog index and
 *         topic pages keep it after their exact post titles are subtracted; every other page,
 *         including blog games and tools, keeps it. Blog pages also meet the markup and door-form
 *         rules (ADR 1090 Decisions 9 and 11). The rules live in content-rules.mjs, where they are
 *         mutation-tested; this file only walks dist/.
 *
 * The copy itself is clean (PM self-check in site-copy-twiceover.md); this gate
 * guards against build-time drift. Allowlist entries are reviewed exceptions —
 * negation or non-advice boilerplate only. Adding one is a content-review decision.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  toolBundleFailures,
  SEARCH_DATA,
  SEARCH_SCRIPT,
  searchBundleFailures,
  searchDataFailures,
  searchWeightFailures,
  IN_APP_PAGES,
  badgeCreditFailures,
  chargeFailures,
  contentSlugFailures,
  crossPageFailures,
  dataCreditFailures,
  disallowedInAppHrefs,
  markedTitleCount,
  normalize,
  pageKind,
  postHeading,
  postStrings,
  scanPage,
  typedPageFailures,
} from "./content-rules.mjs";
import { analysisFailures, clearedByPage } from "./analysis-rules.mjs";
import { ANALYSIS_LIVE, OFF } from "../src/analysis/config.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// `--dist <dir> --content <dir>` check another build and its posts (the fixture build, ci/blog-build.test.mjs).
// Arguments, not environment: the verify job passes none, so the gate on a deploy's artifact always checks dist/ and src/content/blog.
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const dist = arg("--dist") ? resolve(arg("--dist")) : join(root, "dist");
const blogContent = arg("--content") ? resolve(arg("--content")) : join(root, "src/content/blog");

const EXPECTED_PAGES = [
  "index.html",
  "pricing/index.html",
  // The two explainer pages (stock-analyst-platform#3829; ADR 0990, ADR 0993).
  "how-our-analysis-works/index.html",
  "your-portfolio/index.html",
  // The mobile app page (stock-analyst-platform#4598).
  "app/index.html",
  "terms/index.html",
  "privacy/index.html",
  "cookies/index.html",
  "refunds/index.html",
  "delete-account/index.html",
  // The book's public record (stock-analyst-platform#4707).
  "book/index.html",
  // The page after a video (stock-analyst-platform#4776).
  "potato/index.html",
  "404.html",
  ...IN_APP_PAGES,
];

function htmlFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p));
    else if (entry.endsWith(".html")) out.push(p);
  }
  return out;
}

const disclaimer = normalize(readFileSync(join(root, "src/content/disclaimer.txt"), "utf8"));
const failures = [];

let pages;
try {
  pages = htmlFiles(dist);
} catch {
  console.error("FATAL: dist/ not found — run `npm run build` first.");
  process.exit(1);
}

// The posts are the files in the content folder; a page under blog/ is a post only if its slug is one.
const postFiles = existsSync(blogContent) ? readdirSync(blogContent) : [];
failures.push(...contentSlugFailures(postFiles));
const postSlugs = postFiles.filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));

for (const expected of EXPECTED_PAGES) {
  if (!pages.some((p) => relative(dist, p) === expected)) {
    failures.push(`[structure] missing built page: dist/${expected}`);
  }
}

// IN-APP control — the same scan, on the full-chrome /terms, must find its header's /pricing.
// If it finds nothing there, the scan is blind and its silence on the in-app pages proves nothing.
const fullTerms = pages.find((p) => relative(dist, p) === "terms/index.html");
if (fullTerms && !disallowedInAppHrefs(readFileSync(fullTerms, "utf8")).includes("/pricing")) {
  failures.push("[IN-APP] control: the link scan found no /pricing on the full /terms page — scan is blind");
}

const built = pages.map((p) => ({ rel: relative(dist, p), html: readFileSync(p, "utf8") }));

// A list page prints each post's exact heading, description and title; those strings are subtracted
// before its full scan, so a headline with "sell-off" in it is not a violation by itself.
const listStrings = built.filter((b) => pageKind(b.rel, postSlugs) === "post").flatMap((b) => postStrings(b.html));

// The home page's "From the blog" strip marks each title; the gate honors a mark only for a title that is a post's own
// heading (ADR 1090 Amendment 3). The built post's h1 is the post file's title as rendered.
const postTitles = built.filter((b) => pageKind(b.rel, postSlugs) === "post").map((b) => postHeading(b.html)).filter(Boolean);

// A stock page quotes an analysis word for word, so a captured sentence that trips the word scan for an ordinary
// reason ("sell-off") is cleared as that exact sentence, listed for its stock in src/analysis/stocks.mjs.
const cleared = clearedByPage();
for (const page of built) failures.push(...scanPage({ ...page, disclaimer, postSlugs, listStrings, postTitles, cleared: cleared[page.rel] }));
failures.push(...analysisFailures(built, { live: ANALYSIS_LIVE, off: OFF, event: process.env.GITHUB_EVENT_NAME }));

// Control: with posts to show, the built home page carries at least one marked title. If it carries none, the strip
// is gone or its marker was renamed, and the exemption above would be passing on a page it never looked at.
const homePage = built.find((b) => b.rel === "index.html");
if (homePage && postTitles.length && markedTitleCount(homePage.html) === 0) {
  failures.push("[BLOG-STRIP] control: index.html has posts to show but no data-post-title element — the exemption is blind");
}
failures.push(...crossPageFailures(built, postSlugs));
// Every tool page carries the door, so its bundle is scanned as built (Security on #3046, 16 Dec). A tool page with no
// bundle on disk fails: the scan would otherwise pass on a file it never read.
for (const b of built) {
  const slug = /^blog\/tools\/([a-z0-9-]+)\/index\.html$/.exec(b.rel)?.[1];
  if (!slug) continue;
  const file = join(dist, "js", `blog-${slug}.js`);
  if (!existsSync(file)) failures.push(`[BLOG-DOOR] ${b.rel}: no built bundle dist/js/blog-${slug}.js to scan`);
  else failures.push(...toolBundleFailures([{ url: `/js/blog-${slug}.js`, js: readFileSync(file, "utf8") }]));
}
// The blog search (ADR 1197): its bundle and its data, as built. Its rows are the post and playable pages above.
const searchFiles = [SEARCH_SCRIPT, SEARCH_DATA].map((u) => join(dist, u));
if (!searchFiles.every((f) => existsSync(f))) failures.push(`[BLOG-SEARCH] dist is missing ${SEARCH_SCRIPT} or ${SEARCH_DATA}`);
else {
  const [bundle, data] = searchFiles.map((f) => readFileSync(f, "utf8"));
  const pageUrls = built
    .filter((b) => pageKind(b.rel, postSlugs) === "post" || /^blog\/(?:play|tools)\/[^/]+\/index\.html$/.test(b.rel))
    .map((b) => `/${b.rel.replace(/\/index\.html$/, "")}`);
  failures.push(...searchBundleFailures(bundle), ...searchDataFailures(data, pageUrls, (path) => built.find((b) => b.rel === `${path.slice(1)}/index.html`)?.html ?? null), ...searchWeightFailures({ bundle, data }));
}
failures.push(...badgeCreditFailures(built));
failures.push(...typedPageFailures(built, readdirSync(dist).filter((f) => /^sitemap.*\.xml$/.test(f)).map((f) => readFileSync(join(dist, f), "utf8"))));
failures.push(...dataCreditFailures(built));
failures.push(...chargeFailures(built));

if (failures.length) {
  console.error("CONTENT CHECK FAILED:\n");
  for (const f of failures) console.error("  - " + f);
  console.error(`\n${failures.length} violation(s).`);
  process.exit(1);
}
console.log(`Content check passed: ${pages.length} built pages, disclaimer identical everywhere, no banned terms.`);

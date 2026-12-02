/**
 * The redesigned homepage's copy, pinned (stock-analyst-platform#3829). Every string here is the build
 * reference's own — `ai-team/design/assets/homepage-3818-v3-2026-09-23.html` v3.4 (ADR 0991), which
 * carries consult 0987's copy tables with the PM's #3935 corrections folded in. Extracted from the
 * artifact programmatically, never retyped.
 *
 * Pinned literals catch an accidental edit here and nothing more: the canonical source lives in
 * stock-analyst-platform. A reword is a Growth/Designer change to the artifact first, then this file.
 * The FAQ, the plan lines and the section list have their own suites (faq-structure, pricing-strip-
 * and-closing-band, src/data/sections).
 *
 * Source-level, the convention this repo uses: the page's text is its own source plus the components
 * it renders, tags stripped and whitespace collapsed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(p, "utf8");
const index = read(join(here, "index.astro"));
const components = readdirSync(join(here, "..", "components"))
  .filter((f) => f.endsWith(".astro"))
  .map((f) => read(join(here, "..", "components", f)));

/** Text as a reader meets it: comments, frontmatter and tags gone, entities decoded, spaces collapsed. */
function text(src) {
  return src
    .replace(/^---[\s\S]*?---/, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ");
}
const pageText = [index, ...components].map(text).join(" ");

// #4696 (Growth, 2026-12-02): SOC 2 is SnapTrade's own claim, so each mention is a link to SnapTrade's statement.
const SOC2_LINK = '<a href="https://snaptrade.com/security" target="_blank" rel="noopener noreferrer">SOC 2 Type II</a>';
describe("no unsupported assurance about SnapTrade or the connection (#4696)", () => {
  it("says SOC 2 only inside a link to SnapTrade's statement, and never certified, audited or bank-grade", () => {
    const sources = [index, ...components];
    expect.soft(index).toContain(`Connections run through SnapTrade (${SOC2_LINK}) and are authorized by your broker.`);
    for (const src of sources) expect.soft(src.replaceAll(SOC2_LINK, "")).not.toMatch(/SOC(?:\s|&nbsp;|-)?2/i);
    expect.soft(pageText).not.toMatch(/bank-grade/i);
    expect.soft(pageText).not.toMatch(/SnapTrade[^.]{0,80}(certified|audited)|(certified|audited)[^.]{0,80}SnapTrade/i);
  });
});

const PINNED = [
    ["hero", [
      "A second look at your own book.",
      "The rules you set, checked on every position they fit in your brokerage account.",
      "Connect your broker →",
      "Or analyze any US-listed stock, down to a projected price for each horizon. No account needed.",
      "Analyze",
      "Illustrative example with made-up figures and positions.",
    ]],
    ["band", [
      "Inside an analysis",
    ]],
    ["synthesis", [
      "How the sections become three projected prices.",
      "Our AI weighs every section your plan shows, from the options market and the news to what traders on X are saying and the macro backdrop. Then it projects a price for about two weeks, three months and six months out, each with the thesis behind it.",
      "Illustrative example with made-up figures.",
    ]],
    ["portfolio", [
      "Your book, with your own rules checked on the positions they fit.",
      "Connect your broker and Your Portfolio lists everything you hold. Positions that have hit one of your rules come first: a profit target, a max loss or an expiry line you set. Open a position to see its breakevens and where each rule stands on current prices. For an options structure, scenarios show it at other prices. Paths show what you could do next, from making no change to rolling, each with its math.",
      "Illustrative example with made-up positions.",
    ]],
    ["broker connection", [
      "Connect with the broker login you already have.",
      "Interactive Brokers, Schwab, Fidelity, Robinhood, E*Trade, tastytrade, Webull, Vanguard and more are supported.",
      "Connections run through SnapTrade ( SOC 2 Type II ) and are authorized by your broker. You sign in through SnapTrade or your broker, and TwiceOver never sees your credentials.",
    ]],
    ["facts strip", [
      "4",
      "Paths for each options structure you hold: up to four choices, each with its math.",
      "3",
      "Horizons in every analysis: about two weeks, three months and six months out. Each gets its own projected price and date.",
    ]],
    ["trust plate", [
      "Real data under every number",
      "Every figure sourced",
      "Quotes, options and news data come from data vendors. Insider trades come from SEC filings, and short interest from FINRA. Every figure names its source and the time it was fetched.",
      "Traders on X, in the analysis",
      "Voices brings in what prominent traders on X are saying about the stock, each post linked and summed up in one line.",
      "The macro backdrop, graphed",
      "The VIX, the S&P 500, Treasury yields, inflation, jobs, the dollar and commodities, each graphed against its past year.",
    ]],
    ["closing band", [
      "See it on your own book.",
      "Connect your broker to see your own positions, or analyze any US-listed stock.",
      "Your Portfolio comes with every plan.",
      "Core and Premium give the analysis more to weigh. Core adds the news, market voices, earnings and the options market. Premium adds the largest options trades, earnings history and insider activity.",
    ]],
];

describe("the homepage states the signed-off copy", () => {
  // The phone section's words are the /app headline and sub (app-launch-surfaces.md §2), held once in
  // app-launch.mjs and pinned verbatim there (app-launch.test.mjs); here, that the section renders them.
  // The lone-badge "… app coming soon." line is per variant and is checked on the built pages
  // (ci/app-launch-rules.mjs); this pins only that the pre-launch section copy is gone.
  it("renders the phone section from the /app headline and sub, not the pre-launch copy", () => {
    const showcase = read(join(here, "..", "components", "MobileShowcase.astro"));
    expect.soft(showcase).toContain("{APP_COPY.headline}");
    expect.soft(showcase).toContain("{APP_COPY.sub}");
    expect.soft(pageText).not.toMatch(/coming to your phone|iOS & Android · coming soon/i);
  });

  for (const [section, strings] of PINNED) {
    it(`carries the ${section} strings verbatim`, () => {
      for (const s of strings) expect.soft(pageText, s).toContain(s);
    });
  }

  it("states the section count and its per-plan line from the one section list, never typed", () => {
    // The values themselves ("13", "6 on Free, 10 on Core, all 13 on Premium") are pinned where
    // they are computed, src/data/sections.test.mjs.
    const strip = index.slice(index.indexOf('class="depth-strip"'), index.indexOf('class="pricing-strip '));
    expect.soft(strip).toContain('{sectionsOn("premium").length}');
    expect.soft(strip).toContain("{sectionCountLine()}");
    expect.soft(strip).not.toMatch(/>\s*13\s*</);
  });

  it("keeps the ticker box's placeholder and its pinned form attributes", () => {
    expect.soft(index).toContain('placeholder="A stock — NVDA"');
    expect.soft(index).toMatch(/<form class="entry-box" id="entry-form" action="\/go\/try" method="get"/);
  });

  it("drops every retired string the redesign replaces", () => {
    for (const gone of [
      "Two doors",
      "How it works",
      "Same broker. Nothing new.",
      "What's in every read",
      "Get the read",
      "Depth, never a verdict.",
      // #3842's done-condition: no sentence says the analysis runs on the reader's positions.
      "runs on the positions you actually hold",
      "same read runs on the positions",
      // The trial disclosure leaves the closing band for /pricing (consult 0987 §2).
      "Core starts with a 14-day trial.",
      // Founder 2026-10-24 (#4498): the defensive sections leave the page; the footer disclaimer stays.
      "What TwiceOver is",
      "Built the honest way",
      "what would break the call",
    ]) {
      expect.soft(pageText, gone).not.toContain(gone);
    }
  });
});

describe("the homepage's section order (consult 0987 §1, kept by the founder)", () => {
  it("runs hero → band → synthesis → Portfolio → broker → facts → pricing → mobile → trust → FAQ → close", () => {
    const markers = [
      'class="hero"',
      "<AnalysisBand",
      'class="synth ',
      'class="pv ',
      'class="connect"',
      'class="depth-strip"',
      'class="pricing-strip ',
      "<MobileShowcase",
      'class="trust-plate"',
      'class="faq ',
      'class="closing-band"',
    ];
    const at = markers.map((m) => index.indexOf(m));
    for (const [i, m] of markers.entries()) expect.soft(at[i], m).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

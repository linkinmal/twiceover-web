// The stock pages' gate rules (stock-analyst-platform#4594): each shown to fail on a page that breaks it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analysisFailures, analysisPageFailures, clearedByPage, darkFailures, missingFailures } from "./analysis-rules.mjs";
import { scanPages } from "./check-entry-box.mjs";
import { scanPage } from "./content-rules.mjs";
import { runHref } from "../worker/analysis.js";

const page = ({ head = "", main = "", robots = '<meta name="robots" content="noarchive">', title = "EXMP analysis" } = {}) =>
  `<!doctype html><html><head><title>${title}</title>${robots}<meta name="description" content="The evidence on EXMP.">${head}</head>
<body><header><a href="/go/signin">Sign in</a></header><main>
<a data-run="EXMP" rel="nofollow" href="${runHref("EXMP").replaceAll("&", "&#38;")}">Run it now</a>
<a href="https://www.sec.gov/Archives/x.htm">filing</a> <a href="/analysis">All</a> <p data-until="2027-01-18T19:12:00Z">$50.00</p>
${main}</main><footer><a href="https://x.com/x">X</a></footer></body></html>`;

const check = (html, rel = "analysis/exmp/index.html") => analysisPageFailures({ rel, html });

describe("a stock page", () => {
  it("passes as the template is bound to write it", () => {
    expect(check(page())).toEqual([]);
  });

  it("may carry the call's word in the panel, and a source's own use of one in its text", () => {
    expect(check(page({ main: '<section id="projection"><h2>Bullish</h2></section><p>The Fed called its stance neutral.</p>' }))).toEqual([]);
  });

  it.each([
    ["no recall mark", { robots: "" }, /noarchive/],
    ["a price in the title", { title: "EXMP: $50.00 ahead" }, /price in the title/],
    ["a price in a share card", { head: '<meta property="og:description" content="Points to $ 50">' }, /price in the og:description/],
    ["the call's word in the title", { title: "EXMP: slightly bullish" }, /the call's word in the title/],
    ["the call's word in a heading outside the panel", { main: "<h2>Neutral over 3 months</h2>" }, /outside the projection panel/],
    ["the call's word in a drawing's label outside the panel", { main: '<svg role="img" aria-label="Bearish"></svg>' }, /outside the projection panel/],
    ["a script", { main: '<script src="/js/x.js"></script>' }, /script, form or embed/],
    ["a handler", { main: '<img src="/x.png" onerror="alert(1)">' }, /event handler/],
    ["a date it cannot expire on", { main: '<p data-until="soon">x</p>' }, /is not an instant/],
    ["a link to anywhere else", { main: '<a href="https://evil.example/">x</a>' }, /outside the allow-list/],
    ["a protocol-relative link", { main: '<a href="//evil.example/">x</a>' }, /outside the allow-list/],
    ["a script address", { main: '<a href="javascript:alert(1)">x</a>' }, /outside the allow-list/],
    ["a crossing a crawler may follow", { main: '<a href="/go/connect">x</a>' }, /not rel="nofollow"/],
    ["a run link for another stock", { main: `<a data-run="JPM" rel="nofollow" href="${runHref("JPM").replaceAll("&", "&#38;")}">x</a>` }, /not this page's own/],
  ])("fails with %s", (_name, parts, why) => {
    expect(check(page(parts))).toEqual([expect.stringMatching(why)]);
  });

  it("fails with no way to run it, or at an address the site does not have", () => {
    expect.soft(check('<html><head><meta name="robots" content="noarchive"></head><body><main></main></body></html>')).toEqual([expect.stringMatching(/no "Run it now"/)]);
    expect.soft(check(page(), "analysis/brk.b/index.html")).toEqual([expect.stringMatching(/not an address/)]);
  });
});

describe("a build that could deploy while the pages are off", () => {
  const built = [{ rel: "analysis/exmp/index.html" }, { rel: "index.html" }];
  it.each([
    ["push", 1],
    ["schedule", 1],
    ["workflow_dispatch", 1],
    ["pull_request", 0],
    [undefined, 0],
  ])("on %s", (event, n) => {
    expect(darkFailures(built, { live: [], event })).toHaveLength(n);
  });

  it("fails a build where a released ticker has no page, unless the stock is switched off", () => {
    const pages = [{ rel: "analysis/jpm/index.html" }];
    expect.soft(missingFailures(pages, { live: ["JPM", "NFLX"] })).toEqual([expect.stringMatching(/NFLX/)]);
    expect.soft(missingFailures(pages, { live: ["JPM", "NFLX"], off: ["NFLX"] })).toEqual([]);
  });

  it("is allowed for a released page and the index, and for no other page", () => {
    const pages = [{ rel: "analysis/jpm/index.html" }, { rel: "analysis/nflx/index.html" }, { rel: "analysis/index.html" }];
    expect(darkFailures(pages, { live: ["JPM"], event: "push" })).toEqual([expect.stringMatching(/analysis\/nflx/)]);
    expect(analysisFailures([{ rel: "index.html", html: "" }], { live: [], event: "push" })).toEqual([]);
  });
});

describe("the gates every page already passes reach these too", () => {
  const disclaimer = "Informational only.";

  it("declares a stock page by shape, with no script, without a row per stock", () => {
    const pages = [{ rel: "analysis/exmp/index.html", html: page() }, { rel: "analysis/index.html", html: "<html></html>" }];
    expect.soft(scanPages(pages, {})).toEqual([]);
    expect.soft(scanPages([{ rel: "analysis/exmp/index.html", html: '<script src="/js/x.js"></script>' }], {}).join()).toMatch(/expected 0 external/);
  });

  it("refuses a banned word in captured prose unless that exact sentence is cleared in the list of stocks", () => {
    const html = page({ main: `<p>A sell-off in May took it to 46.10.</p><footer>${disclaimer}</footer>` });
    const scan = (cleared) => scanPage({ rel: "analysis/exmp/index.html", html, disclaimer, cleared });
    expect.soft(scan([])).toEqual([expect.stringMatching(/banned term "sell"/)]);
    expect.soft(scan(["A sell-off in May took it to 46.10."])).toEqual([]);
    expect.soft(clearedByPage([{ ticker: "EXMP", cleared: ["x"] }, { ticker: "JPM" }])).toEqual({ "analysis/exmp/index.html": ["x"] });
  });
});

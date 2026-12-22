/**
 * The stock pages, built (stock-analyst-platform#4594). Renders the made-up EXMP record through the real templates
 * and runs the real gates over the output, then serves the built page past each expiry rule as the site's Worker
 * would. The build writes to a temp folder, never to dist/.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analysisFailures } from "./analysis-rules.mjs";
import { scanPages } from "./check-entry-box.mjs";
import { scanPage } from "./content-rules.mjs";
import { oneBuildAtATime } from "./one-build.mjs";
import * as W from "../src/analysis/words.mjs";
import { applyClock } from "../worker/analysis.js";

const root = new URL("..", import.meta.url).pathname;
const astro = join(root, "node_modules/astro/astro.js");
const RECORD = JSON.parse(readFileSync(join(root, "test-fixtures/analysis/records/EXMP.json"), "utf8"));
const DISCLAIMER = readFileSync(join(root, "src/content/disclaimer.txt"), "utf8").replace(/\s+/g, " ").trim();
const outs = [];

function build(env) {
  const out = mkdtempSync(join(tmpdir(), "analysis-build-"));
  outs.push(out);
  return oneBuildAtATime(root, () => {
    for (const script of ["scripts/build-tokens.mjs", "scripts/build-blog-scripts.mjs"]) {
      const s = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
      if (s.status !== 0) throw new Error(s.stderr);
    }
    const clean = { ...process.env, ANALYSIS_PREVIEW: "", ANALYSIS_DATA_DIR: "" };
    const r = spawnSync(process.execPath, [astro, "build", "--outDir", out], { cwd: root, env: { ...clean, ...env }, encoding: "utf8", timeout: 120000 });
    if (r.status !== 0) throw new Error(`astro build failed:\n${r.stdout}\n${r.stderr}`);
    return out;
  });
}

const read = (dir, p) => readFileSync(join(dir, p), "utf8");
const PAGE = "analysis/exmp/index.html";

let preview;
let release;
let html;
beforeAll(() => {
  preview = build({ ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: "test-fixtures/analysis/records" });
  release = build({ ANALYSIS_DATA_DIR: "test-fixtures/analysis/records" });
  html = read(preview, PAGE);
}, 300000);
afterAll(() => outs.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("the built stock page", () => {
  const main = () => new JSDOM(html).window.document.querySelector("main").textContent.replace(/\s+/g, " ");

  it("prints every figure and sentence of its record", () => {
    const text = main();
    const r = RECORD;
    const expected = [
      r.company,
      r.asOfDisplay,
      r.price.value,
      r.price.change,
      r.technicals.ma50,
      r.technicals.ma200,
      r.technicals.range52w.low,
      r.technicals.range52w.high,
      r.fundamentals.marketCap,
      r.fundamentals.peRatio,
      `$${r.fundamentals.eps}`,
      ...r.peers.rows.flatMap((x) => [x.ticker, x.marketCap, x.return3m, x.peRatio]),
      r.peers.returnMedian.median,
      r.peers.peRatioMedian.median,
      ...r.moves.rows.flatMap((x) => [x.low, x.high, x.median, x.endedHigher]),
      ...r.sensitivity.rows.flatMap((x) => [x.symbol, x.beta, x.correlation]),
      ...[...r.sectorRegime, ...r.macro].flatMap((u) => [u.text, ...(u.scenarios ?? [])]),
      ...r.filings.rows.map((x) => x.headline),
      ...r.projection.horizons.flatMap((h) => [h.price, h.thesis, h.condition]),
    ];
    for (const s of expected) expect.soft(text, s).toContain(String(s));
    for (const s of W.summarySentences(r)) expect.soft(text, s).toContain(s);
  });

  it("says whose figure each price is, above it", () => {
    const boxes = [...new JSDOM(html).window.document.querySelectorAll(".h[data-until]")];
    expect(boxes).toHaveLength(3);
    for (const b of boxes) expect.soft(b.querySelector(".marker").textContent).toBe(W.MARKER);
  });

  it("keeps every projected price out of the title, the description and the share tags", () => {
    const head = html.slice(0, html.indexOf("</head>"));
    for (const h of RECORD.projection.horizons) expect.soft(head).not.toContain(h.price);
    expect.soft(head).not.toContain("$");
    expect.soft(head).toContain('content="https://twiceover.io/analysis-share/exmp.png"');
    expect.soft(existsSync(join(preview, "analysis-share/exmp.png"))).toBe(true);
    expect.soft(existsSync(join(preview, "analysis-share/index.png"))).toBe(true);
  });

  it("passes the gates every page passes, and its own", () => {
    const pages = [PAGE, "analysis/index.html"].map((rel) => ({ rel, html: read(preview, rel) }));
    for (const p of pages) expect.soft(scanPage({ ...p, disclaimer: DISCLAIMER }), p.rel).toEqual([]);
    expect.soft(analysisFailures(pages, { live: [], event: "pull_request" })).toEqual([]);
    expect.soft(scanPages(pages, {})).toEqual([]);
  });

  it("is in the sitemap and linked from the footer of the build that carries it", () => {
    expect.soft(read(preview, "sitemap-0.xml")).toContain("https://twiceover.io/analysis/exmp<");
    expect.soft(read(preview, "pricing/index.html")).toContain('href="/analysis"');
  });
});

// The acceptance line (PM, #4594): a page dated past each rule shows no expired price.
describe("the built page, served after a price is due off", () => {
  const prices = RECORD.projection.horizons.map((h) => h.price);
  const last = RECORD.projection.horizons.map((h) => h.expiresAt).sort().at(-1);

  it("carries all three a minute before", () => {
    const served = applyClock(html, new Date(Date.parse(last) - 60_000));
    for (const p of prices) expect.soft(served).toContain(p);
  });

  it("carries none of them at the instant, and says why the section is off", () => {
    const served = applyClock(html, new Date(last));
    for (const p of prices) expect.soft(served, p).not.toContain(p);
    for (const h of RECORD.projection.horizons) expect.soft(served).not.toContain(h.thesis);
    expect.soft(served).toContain("We removed our projection.");
    expect.soft(served).not.toContain('href="#projection"');
  });

  it("drops the report line and says the figures are from before it, once the report is close", () => {
    const before = applyClock(html, new Date(Date.parse(RECORD.reportNoticeFrom) - 60_000));
    const after = applyClock(html, new Date(RECORD.reportNoticeFrom));
    expect.soft(before).toContain("Next report:");
    expect.soft(before).not.toContain("These figures are from before");
    expect.soft(after).not.toContain("Next report:");
    expect.soft(after).toContain("These figures are from before");
  });
});

describe("a company that lost money", () => {
  it("prints the loss per share sign first", () => {
    const data = mkdtempSync(join(tmpdir(), "analysis-data-"));
    outs.push(data);
    const r = structuredClone(RECORD);
    r.fundamentals.eps = "-4.38";
    writeFileSync(join(data, "EXMP.json"), JSON.stringify(r));
    const page = read(build({ ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: data }), PAGE);
    expect.soft(page).toContain("−$4.38");
    expect.soft(page).not.toContain("$-");
  }, 150000);
});

// The 320-wide price line is for phones: from 640 px the wide one shows (the Designer's gate).
describe("the price line's two drawings", () => {
  it("swap at 640 px", () => {
    const css = readFileSync(join(root, "src/components/analysis/analysis.css"), "utf8");
    const block = /@media \(min-width: 640px\) \{([\s\S]*?)\n\}/.exec(css)[1];
    expect.soft(block).toContain(".stock-page .chart--narrow { display: none; }");
    expect.soft(block).toContain(".stock-page .chart--wide { display: block; }");
  });
});

describe("a release build while no page is released", () => {
  it("has no page, no index, no share image, no sitemap entry and no link", () => {
    expect.soft(existsSync(join(release, "analysis"))).toBe(false);
    expect.soft(existsSync(join(release, "analysis-share"))).toBe(false);
    expect.soft(read(release, "sitemap-0.xml")).not.toContain("/analysis");
    expect.soft(read(release, "pricing/index.html")).not.toContain('href="/analysis"');
  });
});

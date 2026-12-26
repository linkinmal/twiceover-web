/**
 * The stock pages, built (stock-analyst-platform#4594). Renders the made-up EXMP record through the real templates
 * and runs the real gates over the output, then serves the built page past each expiry rule as the site's Worker
 * would. The build writes to a temp folder, never to dist/.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analysisFailures } from "./analysis-rules.mjs";
import { scanPages } from "./check-entry-box.mjs";
import { scanPage } from "./content-rules.mjs";
import { oneBuildAtATime, runNode } from "./one-build.mjs";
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
  return oneBuildAtATime(root, async () => {
    for (const script of ["scripts/build-tokens.mjs", "scripts/build-blog-scripts.mjs"]) {
      const s = await runNode([script], { cwd: root });
      if (s.status !== 0) throw new Error(s.stderr);
    }
    const clean = { ...process.env, ANALYSIS_PREVIEW: "", ANALYSIS_DATA_DIR: "" };
    const r = await runNode([astro, "build", "--outDir", out], { cwd: root, env: { ...clean, ...env }, timeout: 120000 });
    if (r.status !== 0) throw new Error(`astro build failed:\n${r.stdout}\n${r.stderr}`);
    return out;
  });
}

const read = (dir, p) => readFileSync(join(dir, p), "utf8");
const PAGE = "analysis/exmp/index.html";

let preview;
let release;
let html;
beforeAll(async () => {
  preview = await build({ ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: "test-fixtures/analysis/records" });
  release = await build({ ANALYSIS_DATA_DIR: "test-fixtures/analysis/records" });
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
    expect(boxes).toHaveLength(2);
    expect.soft(html).not.toMatch(/6-month projection|FAR ·/);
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

  it("carries both a minute before", () => {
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
  it("prints the loss per share sign first", async () => {
    const data = mkdtempSync(join(tmpdir(), "analysis-data-"));
    outs.push(data);
    const r = structuredClone(RECORD);
    r.fundamentals.eps = "-4.38";
    writeFileSync(join(data, "EXMP.json"), JSON.stringify(r));
    const page = read(await build({ ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: data }), PAGE);
    expect.soft(page).toContain("−$4.38");
    expect.soft(page).not.toContain("$-");
  }, 150000);
});

describe("after its earnings reports", () => {
  const block = (page) => new JSDOM(page).window.document.querySelector(".stock-page .rep");
  const lines = (page) => [...block(page).querySelectorAll("p")].map((p) => p.textContent);
  const rows = (page) => [...block(page).querySelectorAll(".rrow")].map((li) => li.textContent.replace(/\s+/g, " ").trim());
  const what = "From the closing price before each report to the next closing price.";

  it("leads the evidence, with each row's date, timing and move", () => {
    const doc = new JSDOM(html).window.document;
    expect(doc.querySelector(".cols > div > section").className).toBe("sec rep");
    expect(rows(html)).toEqual(["12 Nov 2026after the close +6.8%", "13 Aug 2026before the open −4.1%", "14 May 2026 move not shown", "19 Feb 2026after the close move not shown"]);
    expect([...block(html).querySelectorAll(".rrow a")].map((a) => a.getAttribute("href"))).toEqual(["q3", "q2", "q1", "q4"].map((q) => `https://www.sec.gov/Archives/edgar/data/1/exmp-${q}.htm`));
    expect(lines(html)[0]).toBe(what);
    expect(block(html).querySelector(".note").textContent).toBe("Report dates from company filings · Market Data from Tiingo.com");
    expect(block(html).querySelector(".note a").getAttribute("href")).toBe("https://www.tiingo.com");
    expect(block(html).textContent).not.toMatch(/average|typical|expected|beat|miss|\$\d/i);
  });

  it("says in the search description that the page shows it, and puts no figure of it in the head", () => {
    const head = html.slice(0, html.indexOf("</head>"));
    expect.soft(head).toContain("Also how the price moved after recent earnings reports.");
    expect.soft(head).not.toMatch(/6\.8|4\.1%/);
  });

  it("says the coming report is not in the list, from the report cut and not before", () => {
    const line = "The 18 Feb report is not in this list.";
    expect.soft(applyClock(html, new Date(Date.parse(RECORD.reportNoticeFrom) - 60_000))).not.toContain(line);
    const after = applyClock(html, new Date(RECORD.reportNoticeFrom));
    expect.soft(after).toContain(line);
    expect.soft(rows(after)).toHaveLength(4);
  });

  // One record a state, in one build.
  describe("in its other states", () => {
    const row = (date, timing = "after the close", more = {}) => ({ date, timing, url: "https://www.sec.gov/x.htm", ...more });
    const FOUR = [row("2026-11-12"), row("2026-08-13"), row("2026-05-14"), row("2026-02-19")];
    const STATES = {
      FEWER: { reports: FOUR.slice(0, 2), moves: [9.4, 0] },
      NONE: { reports: [], moves: [] },
      NOMOVE: { reports: FOUR.map((r) => ({ ...r, noClose: true })), moves: [] },
      MISSNG: { reports: FOUR.slice(0, 3), missing: 1, moves: [1, 2, 3] },
      PEND: { reports: [row("2027-01-03", "after the close", { pending: true }), ...FOUR.slice(0, 3)], moves: [undefined, 1, 2, 3] },
      HELD: { reports: [row("2027-02-18"), ...FOUR.slice(0, 3)], moves: [1, 2, 3, 4] },
      NODATE: { reports: FOUR, moves: [1, 2, 3, 4], report: null },
      SMALL: { reports: FOUR, moves: [-28.6, 0.1, -0.3, 0] },
    };
    const page = {};
    beforeAll(async () => {
      const dir = mkdtempSync(join(tmpdir(), "analysis-moves-"));
      outs.push(dir);
      mkdirSync(join(dir, "records"));
      mkdirSync(join(dir, "report-moves"));
      const answers = [];
      for (const [ticker, s] of Object.entries(STATES)) {
        const record = { ...structuredClone(RECORD), ticker, ...("report" in s ? { report: s.report } : {}) };
        writeFileSync(join(dir, "records", `${ticker}.json`), JSON.stringify(record));
        s.moves.forEach((pct, i) => pct !== undefined && answers.push({ t: ticker, date: s.reports[i].date, when: "amc", pct }));
      }
      writeFileSync(join(dir, "report-moves/reports.json"), JSON.stringify(STATES));
      writeFileSync(join(dir, "report-moves/answer.json"), JSON.stringify({ ok: true, kind: "past-moves", source: "Tiingo", rows: answers, rehearsal: false }));
      const out = await build({ ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: join(dir, "records") });
      for (const ticker of Object.keys(STATES)) page[ticker] = read(out, `analysis/${ticker.toLowerCase()}/index.html`);
    }, 150000);

    it("fewer than four says how many, and a move of nothing has no sign and no bar", () => {
      expect.soft(lines(page.FEWER)).toContain("2 reports on record.");
      expect.soft(rows(page.FEWER)[1]).toContain("0.0%");
      expect.soft(block(page.FEWER).querySelectorAll(".rrow")[1].querySelector("rect")).toBeNull();
    });

    it("a very small move keeps a 3 px bar on its own side of zero", () => {
      const bars = [...block(page.SMALL).querySelectorAll(".rrow svg")].map((svg) => {
        const stub = svg.querySelector('rect[width="3"]');
        return stub ? `${stub.getAttribute("fill")} ${stub.getAttribute("transform") ?? "right"}` : null;
      });
      expect(bars).toEqual(["#a33028 translate(-3 0)", "#14684b right", "#a33028 translate(-3 0)", null]);
    });

    it.each([
      ["NONE","No earnings reports on record for Example Machinery Corp."],
      ["NOMOVE", "We can’t show how the price moved after Example Machinery Corp.’s reports."],
    ])("%s is one line: no list, no credit, and the description is silent", (ticker, line) => {
      expect.soft(lines(page[ticker])).toEqual([line]);
      expect.soft(block(page[ticker]).querySelector("ul, a")).toBeNull();
      expect.soft(page[ticker]).not.toContain("after recent earnings reports");
    });

    it("a report whose day is unknown is said to be missing", () => {
      expect(lines(page.MISSNG)).toContain("One report is missing from this list.");
    });

    it("a report just out has its row, its move not in yet", () => {
      expect(rows(page.PEND)[0]).toBe("3 Jan 2027after the close move not in yet");
    });

    it("does not call a report absent once its row is in", () => {
      expect(applyClock(page.HELD, new Date(RECORD.reportNoticeFrom))).not.toContain("is not in this list");
    });

    it("never prints a date the company has not announced", () => {
      expect(applyClock(page.NODATE, new Date(RECORD.reportNoticeFrom))).toContain("A newer report may not be in this list.");
    });
  });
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

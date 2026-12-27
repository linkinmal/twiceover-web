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
import { shareSvg } from "../src/analysis/art.mjs";
import * as W from "../src/analysis/words.mjs";
import { trimmed } from "../test-fixtures/analysis/exmp.mjs";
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
      "$2.50",
      ...r.peers.rows.flatMap((x) => [x.ticker, x.marketCap, x.return3m, x.peRatio]),
      r.peers.returnMedian.median,
      r.peers.peRatioMedian.median,
      ...r.moves.rows.flatMap((x) => [x.low, x.high, x.median, x.endedHigher]),
      ...r.sensitivity.rows.flatMap((x) => [x.symbol, x.beta, x.correlation]),
      ...[...r.sectorRegime, ...r.macro].flatMap((u) => [u.text, ...(u.scenarios ?? [])]),
      ...r.filings.rows.map((x) => x.headline),
      ...panelSaid(r.projection),
    ];
    for (const s of expected) expect.soft(text, s).toContain(String(s));
    for (const s of W.summarySentences(r)) expect.soft(text, s).toContain(s);
  });

  // A picture of the word or of the price says whose they are, for how long, of which stock and from which day.
  it("says whose call it is, and from when, above the word and the price", () => {
    const panel = new JSDOM(html).window.document.querySelector("#projection[data-until]");
    const said = [...panel.querySelectorAll("h2, h3, p")].map((el) => el.textContent.replace(/\s+/g, " ").trim());
    expect(said).toEqual([
      "Our projection for 3 months",
      "EXMP · Jan 4, 2027, 14:12 ET",
      "Bullish",
      // The first date is the close's, not the analysis's.
      "$48.20 on Dec 31→ $53 by Apr 6 +10%",
      "Made by our AI without news headlines, option prices or the date of the next report.",
      "Why",
      ...RECORD.projection.reason,
      "What would prove it wrong before Apr 6",
      RECORD.projection.condition,
      "This analysis does not consider your positions, rules, or account.",
    ]);
    const [narrow, wide] = panel.querySelectorAll("svg.proj-chart");
    expect.soft([narrow, wide].map((s) => s.getAttribute("viewBox"))).toEqual(["0 0 320 224", "0 0 560 280"]);
    for (const s of [narrow, wide]) expect.soft([...s.querySelectorAll("text")].map((x) => x.textContent)).toEqual(["Dec 31", "Aug", "Apr 6", "$56 close, Oct 21", "$53", "Wrong on a close below $42.62"]);
    expect.soft(panel.hasAttribute("data-nosnippet")).toBe(true);
  });

  // ADR 1201 Amendment 3, point 3: the word goes where the price goes, and both can be taken off.
  it("keeps the word, the price, the reason and the condition nowhere but in the panel", () => {
    const doc = new JSDOM(html).window.document;
    for (const el of doc.querySelectorAll("#projection")) el.remove();
    const left = doc.documentElement.outerHTML;
    const p = RECORD.projection;
    for (const s of [p.word, p.price, p.percent, ...p.reason, p.condition]) expect.soft(left, s).not.toContain(s);
    expect.soft(doc.querySelector(".jump").textContent).toBe("Our projection for 3 months ↓");
    const index = read(preview, "analysis/index.html");
    const share = shareSvg(RECORD, "");
    for (const s of [p.word, p.price, p.percent]) expect.soft(index + share + W.shareAlt(RECORD), s).not.toContain(s);
  });

  it("keeps every price out of the title, the description and the share tags", () => {
    const head = html.slice(0, html.indexOf("</head>"));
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
/** All the panel took from the capture, and the words of ours that repeat any of it. */
const panelSaid = (p) => [p.word, p.price, p.percent, ...p.reason, p.condition, W.fromPrice(p), W.byDate(p), W.wrongBefore(p), ...(p.wrong ? [W.wrongLine(p.wrong)] : [])];
const panels = (served) => [...new JSDOM(served).window.document.querySelectorAll("#projection")].map((el) => [...el.querySelectorAll("h2, p")].map((x) => x.textContent.trim()));

describe("the built page, served after the price is due off", () => {
  const p = RECORD.projection;

  it("carries it a minute before, and one panel", () => {
    const served = applyClock(html, new Date(Date.parse(p.expiresAt) - 60_000));
    for (const s of panelSaid(p)) expect.soft(served, s).toContain(s);
    expect.soft(panels(served)).toHaveLength(1);
  });

  it("carries nothing of it anywhere at the instant, and says why it is off", () => {
    const served = applyClock(html, new Date(p.expiresAt));
    for (const s of panelSaid(p)) expect.soft(served, s).not.toContain(s);
    expect.soft(served).not.toMatch(/<svg[^>]*proj-chart|projected price|Our projection for 3 months/);
    expect.soft(panels(served)).toEqual([["Our projection", "We removed our projection. This analysis is more than 14 days old."]]);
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

// One record a state, in one build: every way the panel can stand, and the figures the page's own record lacks.
describe("the page in its other states", () => {
  const CUT = "2027-01-14T05:00:00.000Z";
  const priced = (more, rest = {}) => ({ ...rest, projection: { ...RECORD.projection, ...more } });
  const STATES = {
    SPLIT: trimmed("split").record,
    NONE: trimmed("none").record,
    OFF: { projection: undefined },
    REPORT: priced({ expiresAt: CUT }, { reportNoticeFrom: CUT, report: { ...RECORD.report, date: "2027-01-14" } }),
    HIDDEN: priced({ expiresAt: CUT }, { reportNoticeFrom: CUT, report: null }),
    AROUND: priced({ expiresAt: RECORD.asOf }),
    FALLS: priced({ word: "Slightly bearish", percent: "−7.0%", price: "$1,160", from: "$1,247.31", wrong: null }),
    FLAT: priced({ word: "Neutral", percent: "No change", price: "$48.20" }),
    EPS: { fundamentals: { ...RECORD.fundamentals, eps: "18" } },
    LOSS: { fundamentals: { ...RECORD.fundamentals, eps: "-4.38" } },
  };
  const page = {};
  let out;
  beforeAll(async () => {
    const data = mkdtempSync(join(tmpdir(), "analysis-data-"));
    outs.push(data);
    for (const [ticker, s] of Object.entries(STATES)) writeFileSync(join(data, `${ticker}.json`), JSON.stringify({ ...structuredClone(RECORD), ...s, ticker }));
    out = await build({ ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: data });
    for (const ticker of Object.keys(STATES)) page[ticker] = read(out, `analysis/${ticker.toLowerCase()}/index.html`);
  }, 150000);
  const fresh = new Date(Date.parse(RECORD.asOf) + 60_000);
  const NO_PRICE = (ticker) => [["Our projection", `We have no projection to show for ${ticker} on this page.`]];

  it("a split says so under the analysis's date, until a price would have come off", () => {
    const { expiresAt } = STATES.SPLIT.projection;
    expect.soft(panels(applyClock(page.SPLIT, fresh))).toEqual([["Our projection", "SPLIT · Jan 4, 2027, 14:12 ET", "No price for Apr 6: the stock shows no clear direction."]]);
    const after = applyClock(page.SPLIT, new Date(expiresAt));
    expect.soft(panels(after)).toEqual(NO_PRICE("SPLIT"));
    expect.soft(after).not.toMatch(/clear direction|No price for/);
    expect.soft(page.SPLIT).not.toContain('class="jump"');
    expect.soft(page.SPLIT).toContain("TwiceOver AI synthesis");
  });

  it("no price is one line, on any day, with nothing credited to our AI", () => {
    for (const at of [fresh, new Date("2027-06-01T00:00:00Z")]) expect.soft(panels(applyClock(page.NONE, at))).toEqual(NO_PRICE("NONE"));
    expect.soft(page.NONE).not.toContain('class="jump"');
    expect.soft(page.NONE).not.toContain("TwiceOver AI synthesis");
  });

  it("switched off leaves no panel and no word of one", () => {
    expect.soft(page.OFF).not.toMatch(/id="projection"|class="jump"/);
    expect.soft(page.OFF).not.toContain("not our projection");
  });

  it.each([
    ["REPORT", "We removed our projection. It was made before Example Machinery Corp.’s Jan 14 report."],
    ["HIDDEN", "We removed our projection. Example Machinery Corp.’s next report is close or already out."],
  ])("%s: off at the report cut, for that reason, and nothing of it left", (ticker, why) => {
    expect.soft(panels(applyClock(page[ticker], fresh))[0]).toContain("Bullish");
    const served = applyClock(page[ticker], new Date(CUT));
    expect.soft(panels(served)).toEqual([["Our projection", why]]);
    for (const s of panelSaid(STATES[ticker].projection)) expect.soft(served, s).not.toContain(s);
  });

  it("an analysis made around the last report never shows its price", () => {
    const served = applyClock(page.AROUND, fresh);
    expect.soft(panels(served)).toEqual([["Our projection", "We show no projection from this analysis. It was made around Example Machinery Corp.’s last report."]]);
    for (const s of panelSaid(STATES.AROUND.projection)) expect.soft(served, s).not.toContain(s);
  });

  it("a fall and a flat call read as the app words them, and with no close to prove it wrong the chart has no line for one", () => {
    expect.soft(panels(applyClock(page.FALLS, fresh))[0]).toEqual(expect.arrayContaining(["Slightly bearish", "$1,247.31 on Dec 31→ $1,160 by Apr 6 −7.0%"]));
    expect.soft(page.FALLS).not.toContain("Wrong on a close");
    expect.soft(panels(applyClock(page.FLAT, fresh))[0]).toEqual(expect.arrayContaining(["Neutral", "$48.20 on Dec 31→ $48.20 by Apr 6 No change"]));
  });

  it("earnings per share print cents, and a loss its sign first", () => {
    expect.soft(page.EPS).toContain("<dd>$18.00</dd>");
    expect.soft(page.LOSS).toContain("<dd>−$4.38</dd>");
  });

  it("passes the gates in every state", () => {
    const pages = Object.keys(STATES).map((t) => ({ rel: `analysis/${t.toLowerCase()}/index.html`, html: page[t] }));
    for (const p of pages) expect.soft(scanPage({ ...p, disclaimer: DISCLAIMER }), p.rel).toEqual([]);
    expect.soft(analysisFailures(pages, { live: [], event: "pull_request" })).toEqual([]);
  });
});

describe("after its earnings reports", () => {
  const block = (page) => new JSDOM(page).window.document.querySelector(".stock-page .rep");
  const lines = (page) => [...block(page).querySelectorAll("p")].map((p) => p.textContent);
  const rows = (page) => [...block(page).querySelectorAll(".rrow")].map((li) => li.textContent.replace(/\s+/g, " ").trim());
  const what = "From the closing price before each report to the next closing price.";

  it("leads the evidence, with each row's date, timing and move", () => {
    const doc = new JSDOM(html).window.document;
    expect(doc.querySelector(".cols > div > section").className).toBe("sec rep");
    expect(rows(html)).toEqual(["Nov 12, 2026after the close +6.8%", "Aug 13, 2026before the open −4.1%", "May 14, 2026 move not shown", "Feb 19, 2026after the close move not shown"]);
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
    const line = "The Feb 18 report is not in this list.";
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
      expect(rows(page.PEND)[0]).toBe("Jan 3, 2027after the close move not in yet");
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

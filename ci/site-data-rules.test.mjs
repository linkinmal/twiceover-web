/**
 * The judge of the site's data, shown to refuse (ADR 1211 Decision 1; Security's S3 and S4 on
 * stock-analyst-platform#4767). Every case is one change to data that passes.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, describe, expect, it } from "vitest";
import { trimmed } from "../test-fixtures/analysis/exmp.mjs";
import { STOCKS } from "../src/analysis/stocks.mjs";
import { wholeData } from "../test-fixtures/report-count/whole.mjs";
import { judge } from "./check-site-data.mjs";
import { recordFailures, reportFailures } from "./site-data-rules.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const TODAY = "2026-12-24";
const NOW = new Date("2026-12-24T17:00:00Z");
const tmp = mkdtempSync(join(tmpdir(), "judge-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const JPM = STOCKS.find((s) => s.ticker === "JPM");
/** The made-up capture through the real trim, under a stock that has a page. */
const RECORD = {
  ...trimmed("call").record,
  ticker: "JPM",
  company: JPM.company,
};

// The jobs of site-data.yml install nothing, and two of them hold a key or a token on one step (Security's K1 and W1),
// so what they run may reach no package, no playable and no other process.
describe("the judge and the scripts beside it stand alone", () => {
  it.each(["ci/check-site-data.mjs", "ci/check-late-reports.mjs", "scripts/report-moves/find.mjs", "scripts/report-moves/moves.mjs", "scripts/report-moves/add.mjs"])("%s", async (file) => {
    const r = await build({ entryPoints: [join(root, file)], bundle: true, platform: "node", format: "esm", packages: "external", metafile: true, write: false, logLevel: "silent", absWorkingDir: root });
    const inputs = Object.entries(r.metafile.inputs);
    const outside = inputs.flatMap(([, i]) => i.imports).filter((i) => i.external).map((i) => i.path);
    expect.soft(inputs.map(([f]) => f)).toContain("src/report-count/covered.mjs");
    expect.soft(outside.filter((p) => !["node:fs", "node:path", "node:url", "node:util"].includes(p))).toEqual([]);
    expect.soft(inputs.map(([f]) => f).filter((f) => /src\/(playables|blog-tools)\//.test(f))).toEqual([]);
  });
});

describe("the reports and their moves", () => {
  const failures = (change, today = TODAY) => {
    const { reports, answer } = wholeData();
    const next = change?.(reports, answer);
    return reportFailures(next?.reports ?? reports, next?.answer ?? answer, today);
  };

  it("pass as the job writes them", () => {
    expect(failures()).toEqual([]);
  });

  it("pass with a report a person placed and the job has yet to price, and with one that has no close", () => {
    const drop = (a, t, date) => (a.rows = a.rows.filter((r) => !(r.t === t && r.date === date)));
    expect.soft(failures((r, a) => {
      r.C.reports = [{ ...r.C.reports[0], date: "2027-01-14", pending: true }, ...r.C.reports.slice(0, 3)];
      drop(a, "C", "2026-01-14");
    }, "2027-01-15")).toEqual([]);
    expect.soft(failures((r, a) => {
      r.C.reports[3].noClose = true;
      drop(a, "C", "2026-01-14");
    })).toEqual([]);
  });

  it.each([
    ["a stock that is gone", (r) => void delete r.WFC, /has no WFC/],
    ["a stock this site does not cover", (r) => void (r.HOOD = r.WFC), /not covered here/],
    ["a company's name", (r) => void (r.WFC.company = "Buy now"), /WFC has a field that is not known/],
    ["another field in a report", (r) => void (r.WFC.reports[0].note = "Buy now"), /not known/],
    ["a next report beside a stock with a page", (r) => void (r.JPM.next = r.WFC.next), /JPM has a field that is not known/],
    ["no next report beside a stock without one", (r) => void delete r.WFC.next, /WFC\.next/],
    ["a next date in words", (r) => void (r.WFC.next.date = "Buy now"), /not a weekday/],
    ["a next date on a Sunday", (r) => void (r.WFC.next.date = "2027-01-17"), /not a weekday/],
    ["a next timing in words", (r) => void (r.WFC.next.timing = "buy now"), /not one of/],
    ["an announcement with script for its address", (r) => void (r.WFC.next.source = "javascript:alert(1)"), /not an https address/],
    ["rows out of order", (r) => void r.WFC.reports.reverse(), /out of order/],
    ["two reports a week apart", (r) => void (r.WFC.reports[1].date = "2026-10-06"), /less than 20 days apart/],
    ["a report from the future", (r) => void (r.WFC.reports[0].date = "2027-01-14"), /dated after today/],
    ["three reports and no word of the fourth", (r) => void r.WFC.reports.pop(), /does not account/],
    ["another company's filing", (r) => void (r.WFC.reports[0].url = r.C.reports[0].url), /not a filing of this company's/],
    ["a filing off sec.gov", (r) => void (r.WFC.reports[0].url = r.WFC.reports[0].url.replace("www.sec.gov", "www.sec.gov.example")), /not a filing/],
    ["an address on sec.gov that is not a filing", (r) => void (r.WFC.reports[0].url = "https://www.sec.gov/edgar"), /not a filing/],
    ["a move as text", (_r, a) => void (a.rows[0].pct = "1.5"), /percentage/],
    ["a move with two decimals", (_r, a) => void (a.rows[0].pct = 1.55), /percentage/],
    ["a stock that lost more than all of it", (_r, a) => void (a.rows[0].pct = -100.1), /percentage/],
    ["a price beside a move", (_r, a) => void (a.rows[0].close = 311.2), /not known/],
    ["the supplier's name", (_r, a) => void (a.source = "Tiingo"), /not known/],
    ["a rehearsal's made-up moves", (_r, a) => void (a.rehearsal = true), /rehearsal/],
    ["a report with no move", (_r, a) => void a.rows.shift(), /has no move for it/],
    ["a move no report asks for", (_r, a) => void a.rows.push({ ...a.rows[0], date: "2025-10-14" }), /no report asks for/],
    ["a list in place of the reports", () => ({ reports: [] }), /not an object/],
    ["a list in place of the answer", () => ({ answer: [] }), /not an object/],
  ])("are refused with %s", (_name, change, why) => {
    const got = failures(change);
    expect.soft(got.join("\n")).toMatch(why);
    expect.soft(got.join("\n"), "and none of its words are repeated into a log").not.toMatch(/buy now|alert/i);
  });
});

describe("a stock page's record", () => {
  const failures = (change, stocks) => {
    const r = structuredClone(RECORD);
    change?.(r);
    return recordFailures("JPM.json", r, stocks);
  };

  it("passes as the trim writes it", () => {
    expect(failures()).toEqual([]);
  });

  it("passes with a split, with no price, and with the projection switched off", () => {
    expect.soft(failures((r) => (r.projection = trimmed("split").record.projection))).toEqual([]);
    expect.soft(failures((r) => (r.projection = {}))).toEqual([]);
    expect.soft(failures((r) => delete r.projection)).toEqual([]);
    expect.soft(failures((r) => Object.assign(r.projection, { percent: "No change", wrong: null }))).toEqual([]);
  });

  it("passes accented names, dashes, curly quotes and signs, however the accents are stored", () => {
    const say = "Nestlé, Türkiye’s Erdoğan and Škoda — “higher for longer” at ≈4.25% ± 5 µg, €1 → $1.08™.";
    expect.soft(failures((r) => (r.macro[0].text = say))).toEqual([]);
    expect.soft(failures((r) => (r.macro[0].text = say.normalize("NFD")))).toEqual([]);
  });

  // Security ran this on the gate as it was: three failures without the list, none with it.
  it("cannot clear its own sentences: \"Buy now\" is refused with its own list of cleared sentences and without", () => {
    const say = "Buy now and sell your calls today.";
    expect.soft(failures((r) => (r.projection.reason = [say])).join()).toMatch(/projection holds a banned term/);
    expect.soft(failures((r) => Object.assign(r, { cleared: [say] })).join()).toMatch(/a field that is not known/);
    expect.soft(failures((r) => { r.macro[0].text = say; r.cleared = [say]; })).not.toEqual([]);
    // The reviewed list still can, for that sentence and that stock.
    const sellOff = "The sell-off in May took it to 46.10.";
    const thesis = (r) => (r.projection.reason = [sellOff]);
    expect.soft(failures(thesis).join()).toMatch(/banned term/);
    expect.soft(failures(thesis, [{ ...JPM, cleared: [sellOff] }])).toEqual([]);
  });

  it.each([
    ["a field nobody knows", (r) => (r.banner = "x"), /not known/],
    ["a field nobody knows, deep in it", (r) => (r.peers.rows[0].note = "x"), /not known/],
    ["another company's name", (r) => (r.company = "Example Machinery Corp."), /not the one in/],
    ["another stock's file", (r) => (r.ticker = "DAL"), /not/],
    ["a stock with no page", (r) => (r.ticker = "WFC"), /has no page/],
    ["91 closes", (r) => (r.chart = Array.from({ length: 91 }, () => ["2026-09-01", 40.2])), /holds 91, more than 90/],
    ["a link outside the list", (r) => (r.macro[0].url = "https://evil.example/"), /not a link to/],
    ["a web address in its prose", (r) => (r.macro[0].text = "Read more at www.example.org today."), /a web address/],
    ["an email address in a headline", (r) => (r.filings.rows[0].headline = "Write to desk@example.org"), /an email address/],
    ["a barred index's value", (r) => (r.macro[0].text = "The VIX closed at 14.62 on the day."), /states a value/],
    ["a web address in circled letters", (r) => (r.macro[0].text = "Read more at \u24D4\u24E7\u24D0\u24DC\u24DF\u24DB\u24D4.\u24D2\u24DE\u24DC today."), /a web address/],
    ["a barred index in circled letters, with its value", (r) => (r.macro[0].text = "The \u24CB\u24BE\u24CD closed at 14.62 on the day."), /states a value/],
    ["a banned term in a peer group's name", (r) => (r.peers.sector = "Strong buy"), /banned term/],
    ["a banned term split by an invisible letter", (r) => (r.macro[0].text = "Bu\u200by now."), /not text/],
    ["one split by a variation selector", (r) => (r.macro[0].text = "Bu\uFE0Fy now."), /not text/],
    ["one split by a filler that is not drawn", (r) => (r.macro[0].text = "Bu\u3164y now."), /not text/],
    ["one with a Cyrillic letter in it", (r) => (r.macro[0].text = "B\u0443y now."), /not text/],
    ["one in full-width letters", (r) => (r.macro[0].text = "\uFF22\uFF55\uFF59 now."), /not text/],
    ["one with a loose accent in it", (r) => (r.macro[0].text = "Bu\u0332y now."), /not text/],
    ["one in circled letters", (r) => (r.macro[0].text = "\u24B7\u24E4\u24E8 now."), /banned term/],
    ["one in circled letters with a trade mark after it", (r) => (r.macro[0].text = "\u24B7\u24E4\u24E8™ now."), /banned term/],
    ["words in a figure's place that the shape lets by", (r) => (r.technicals.rsi = "$-$14K"), /technicals hold a figure that is not one/],
    ["one with a unit's sign for two of its letters", (r) => (r.macro[0].text = "We reco\u339Cend it."), /banned term/],
    ["one in bracketed letters", (r) => (r.macro[0].text = "\u249D\u24B0\u24B4 now."), /not text/],
    ["one in boxed letters", (r) => (r.macro[0].text = "\u{1F171}\u{1F184}\u{1F188} now."), /not text/],
    ["words in place of a figure", (r) => (r.price.value = "buy now"), /not a figure/],
    ["words in place of a time", (r) => (r.asOfDisplay = "Buy now"), /not the time it holds/],
    ["words in place of the percentage", (r) => (r.projection.percent = "buy now"), /not a percentage/],
    ["words in place of the side that would prove it wrong", (r) => (r.projection.wrong.side = "buy now"), /side is not one of/],
    ["three paragraphs of reason", (r) => (r.projection.reason = ["a", "b", "c"]), /holds 3, more than 2/],
    ["the cards the app drew until 26 December", (r) => (r.projection = { horizons: [] }), /a field that is not known/],
    ["one side of a split", (r) => (r.projection = { split: true, date: "2027-04-06", expiresAt: r.projection.expiresAt, rise: "Buy now" }), /a field that is not known/],
    ["a split with no day to come off", (r) => (r.projection = { split: true, date: "2027-04-06" }), /expiresAt is missing/],
    ["words in place of the call", (r) => (r.projection.word = "Buy now"), /projection.word is not one of/],
    ["words in place of a digest", (r) => (r.raw.screen = "buy now"), /not a digest/],
    ["words in a section's place", (r) => (r.leftOut = ["Buy now"]), /not a section/],
    ["a credit in its own words", (r) => (r.credits = [{ text: "x", href: "javascript:alert(1)" }]), /not one of/],
    ["the supplier's name for a credit", (r) => (r.credits = ["Tiingo"]), /not one of/],
    ["no field that a page needs", (r) => delete r.price, /price is missing/],
  ])("is refused with %s", (_name, change, why) => {
    const got = failures(change).join("\n");
    expect.soft(got).toMatch(why);
    expect.soft(got).not.toMatch(/buy now|desk@example|14\.62/i);
  });
});

describe("the judge on a folder", () => {
  let n = 0;
  const folder = (more = {}) => {
    const dir = join(tmp, String(n++));
    const { reports, answer } = wholeData();
    const files = { "report-moves/reports.json": JSON.stringify(reports), "report-moves/answer.json": JSON.stringify(answer), ...more };
    for (const d of ["report-moves", "analysis"]) mkdirSync(join(dir, d), { recursive: true });
    for (const [path, body] of Object.entries(files)) if (body !== null) writeFileSync(join(dir, path), body);
    return dir;
  };
  const failures = (more) => judge(folder(more), NOW).failures;
  const run = (dir) => spawnSync(process.execPath, [join(root, "ci/check-site-data.mjs"), "--data", dir], { encoding: "utf8" });

  it("passes the reports alone and with a record", () => {
    expect.soft(failures()).toEqual([]);
    expect.soft(failures({ "analysis/JPM.json": JSON.stringify(RECORD) })).toEqual([]);
  });

  it.each([
    ["a file missing", { "report-moves/answer.json": null }, /answer\.json is not there/],
    ["a file that is not JSON", { "report-moves/answer.json": "{" }, /not JSON/],
    ["a file it does not know", { "analysis/notes.txt": "x" }, /not one of its files/],
    ["a file past the limit", { "analysis/JPM.json": JSON.stringify(RECORD) + " ".repeat(262144) }, /more than 262144/],
    ["a record that says \"Buy now\" and clears it", { "analysis/JPM.json": JSON.stringify({ ...RECORD, macro: [{ ...RECORD.macro[0], text: "Buy now." }], cleared: ["Buy now."] }) }, /not known/],
  ])("refuses %s", (_name, more, why) => {
    expect(failures(more).join("\n")).toMatch(why);
  });

  it("refuses a link where a file should be", () => {
    const dir = folder();
    symlinkSync("/etc/hosts", join(dir, "analysis/JPM.json"));
    expect(judge(dir, NOW).failures.join()).toMatch(/not one of its files/);
  });

  // The command verify runs, seen red and then green (Security: shown before the schedule is on).
  it("as the command verify runs: red on \"Buy now\", green without it", () => {
    const { reports, answer } = wholeData();
    reports.WFC.company = "Buy now";
    const red = run(folder({ "report-moves/reports.json": JSON.stringify(reports) }));
    expect.soft(red.status).toBe(1);
    expect.soft(red.stderr).toContain("SITE DATA REFUSED");
    const green = run(folder({ "report-moves/answer.json": JSON.stringify(answer) }));
    expect.soft(green.status, green.stderr).toBe(0);
  });
});

describe("the data this build reads", () => {
  it("passes the judge", () => {
    expect(judge(join(root, "src/data")).failures).toEqual([]);
  });
});

// The one door to the committed records (stock-analyst-platform#4594): the release switch, the per-stock off switch,
// the projection switch and the second check of what goes onto a public page. EXMP is a made-up stock.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EXMP, trimmed } from "../../test-fixtures/analysis/exmp.mjs";
import { OFF } from "./config.mjs";
import { checkRecord, loadRecords } from "./records.mjs";

const RECORD = trimmed("call").record;

const dir = mkdtempSync(join(tmpdir(), "analysis-records-"));
writeFileSync(join(dir, "EXMP.json"), JSON.stringify(RECORD));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const load = (more = {}) => loadRecords({ env: { ANALYSIS_PREVIEW: "1", ANALYSIS_DATA_DIR: dir }, stocks: [EXMP], ...more });

describe("loadRecords", () => {
  it("publishes nothing in a release build while no page is released", () => {
    expect(load({ env: { ANALYSIS_DATA_DIR: dir } })).toEqual([]);
  });

  it("publishes in a release build only the pages that are released, one by one", () => {
    const release = (live) => load({ env: { ANALYSIS_DATA_DIR: dir }, live }).map((r) => r.ticker);
    expect.soft(release(["EXMP"])).toEqual(["EXMP"]);
    expect.soft(release(["JPM"])).toEqual([]);
  });

  it("reads every committed record in a preview, released or not", () => {
    expect(load().map((r) => r.ticker)).toEqual(["EXMP"]);
    expect(load()[0].projection.price).toBe("$53");
  });

  it("removes a stock that is switched off, whatever its record holds", () => {
    expect.soft(load({ off: ["EXMP"] })).toEqual([]);
    expect.soft(OFF).toEqual([]);
  });

  it("drops the projection when the projection switch is off", () => {
    const [r] = load({ projectionOn: false });
    expect.soft(r.projection).toBeUndefined();
    expect.soft(JSON.stringify(r)).not.toContain(RECORD.projection.reason[0]);
  });
});

describe("a record edited by hand is checked again", () => {
  const broken = (change) => {
    const r = structuredClone(RECORD);
    change(r);
    return () => checkRecord("EXMP.json", r, [EXMP]);
  };

  it("passes as the trim wrote it", () => {
    expect(broken(() => {})).not.toThrow();
  });

  it.each([
    ["another version", (r) => (r.v = 2), /version 1/],
    ["a ticker that is not the file's", (r) => (r.ticker = "PEER"), /not its ticker/],
    ["no company", (r) => (r.company = ""), /required field/],
    ["a date that is not one", (r) => (r.asOf = "today"), /required field/],
    ["a link outside the list", (r) => r.macro.push({ url: "https://evil.example/" }), /outside the allow-list/],
    ["markup where the Worker reads an instant", (r) => (r.reportNoticeFrom = '2027-02-18T05:00:00.000Z" onload="x'), /required field/],
    ["a price line point that is not a number", (r) => (r.chart[0][1] = "<script>"), /price line/],
    ["an average that is not a figure", (r) => (r.technicals.ma50 = "46.10</text><script>"), /figure that is not one/],
    ["a report date that is not a day", (r) => (r.report = { date: "soon", source: EXMP.next.source }), /has no source/],
    ["a filing elsewhere", (r) => (r.filings.rows[0].url = "https://evil.example/x"), /does not link sec\.gov/],
    ["a credit in words of its own", (r) => (r.credits[0] = { text: "Buy now", href: "javascript:alert(1)" }), /a credit/],
    ["a report date from nowhere", (r) => (r.report = { date: "2027-02-18", source: "https://evil.example/" }), /has no source/],
    ["earnings per share that are not a figure", (r) => (r.fundamentals.eps = "n/a"), /fundamentals hold a figure that is not one/],
    ["a word that is not the app's", (r) => (r.projection.word = "Buy"), /not one of the app's five/],
    ["a projected price with markup in it", (r) => (r.projection.price = "$53</text><script>"), /a price that is not one/],
    ["a percentage in words", (r) => (r.projection.percent = "a lot"), /a percentage that is not one/],
    ["a starting day after the projected one", (r) => (r.projection.fromDay = "2027-04-07"), /a date that is not one/],
    ["a projection that never comes off", (r) => delete r.projection.expiresAt, /when it comes off/],
    ["markup where the Worker reads when it comes off", (r) => (r.projection.expiresAt = '2027-01-18T19:12:00Z" onload="x'), /when it comes off/],
    ["a close that would prove it wrong with no side", (r) => (r.projection.wrong = { price: "42.62" }), /would prove it wrong/],
    ["a split that also holds a price", (r) => (r.projection.split = true), /more or less than its date/],
    ["the three cards", (r) => (r.projection = { horizons: [] }), /when it comes off/],
    ["a projection with no ending condition", (r) => (r.projection.condition = ""), /no reason or no condition/],
  ])("refuses %s", (_name, change, why) => {
    expect(broken(change)).toThrow(why);
  });

  it("refuses a stock that is not in the list", () => {
    expect(() => checkRecord("EXMP.json", RECORD, [])).toThrow(/not in src\/analysis\/stocks\.mjs/);
  });
});

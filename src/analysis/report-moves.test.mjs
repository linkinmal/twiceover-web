import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reportList, reportMovesFor, stockMoves } from "./report-moves.mjs";
import { STOCKS } from "./stocks.mjs";

const url = (n) => `https://www.sec.gov/Archives/edgar/data/1/exmp-${n}.htm`;
const AFTER = "after the close";
const BEFORE = "before the open";
const row = (date, timing = AFTER, more = {}) => ({ date, timing, url: url(date), ...more });
const answerFor = (rows, more = {}) => ({ ok: true, kind: "past-moves", source: "Tiingo", rows, rehearsal: false, ...more });
const moved = (date, pct, when = "amc", t = "EXMP") => ({ t, date, when, pct });

const ENTRY = { reports: [row("2026-10-20"), row("2026-07-16", BEFORE), row("2026-04-16", null), row("2026-01-20")] };
const ANSWER = answerFor([moved("2026-10-20", 9.4), moved("2026-07-16", 0, "bmo"), moved("2026-01-20", -2)]);
const STOCK = { last: { date: "2026-10-20" } };
const read = (entry = ENTRY, answer = ANSWER, stock = STOCK) => stockMoves("EXMP", entry, answer, stock);

describe("the report list and the route's answer", () => {
  it("joins each report to its own move", () => {
    expect(read().rows.map((r) => [r.date, r.timing, r.move])).toEqual([
      ["2026-10-20", AFTER, 9.4],
      ["2026-07-16", BEFORE, 0],
      ["2026-04-16", null, null],
      ["2026-01-20", AFTER, -2],
    ]);
  });

  it("asks the route for every report it can answer, in its words", () => {
    const reports = { EXMP: { reports: [row("2027-01-14", BEFORE, { pending: true }), row("2026-10-20"), row("2026-07-16", BEFORE), row("2026-04-16", null), row("2026-01-20", AFTER, { noClose: true })] } };
    expect(reportList(reports)).toEqual([
      { t: "EXMP", date: "2026-10-20", when: "amc" },
      { t: "EXMP", date: "2026-07-16", when: "bmo" },
    ]);
  });

  it("shows a report whose next close is not final as not in yet, with no move", () => {
    const entry = { reports: [row("2027-01-14", BEFORE, { pending: true }), ...ENTRY.reports.slice(0, 3)] };
    expect(read(entry).rows[0]).toMatchObject({ pending: true, move: null });
  });

  it.each([
    ["a list that stops before the last report", [ENTRY, ANSWER, { last: { date: "2027-01-14" } }], /stops before it/],
    ["no report at all for a stock that has reported", [{ reports: [] }], /stops before it/],
    ["a report the answer lacks", [ENTRY, answerFor(ANSWER.rows.slice(1))], /2026-10-20: answer\.json has no move/],
    ["a move asked for the other side of the day", [ENTRY, answerFor([moved("2026-10-20", 9.4, "bmo"), ...ANSWER.rows.slice(1)])], /no move for it, after the close/],
    ["a move for a report marked as having no timing", [ENTRY, answerFor([...ANSWER.rows, moved("2026-04-16", 3)])], /marked as having none/],
    ["a move still marked as not in yet", [{ reports: [row("2026-10-20", AFTER, { pending: true })] }], /marked as having none/],
    ["the same report answered twice", [ENTRY, answerFor([...ANSWER.rows, moved("2026-10-20", 1)])], /2026-10-20/],
    ["a rehearsal's made-up prices", [ENTRY, answerFor(ANSWER.rows, { rehearsal: true })], /rehearsal/],
    ["a refusal in place of an answer", [ENTRY, { ok: false, why: ["x"] }], /not the price route's answer/],
    ["five reports", [{ reports: [...ENTRY.reports, row("2025-10-21")] }], /more than 4/],
    ["four reports and one missing", [{ ...ENTRY, missing: 1 }], /more than 4/],
    ["rows out of order", [{ reports: [...ENTRY.reports].reverse() }], /stops before|not older/],
    ["a link off sec.gov", [{ reports: [{ ...ENTRY.reports[0], url: "https://www.benzinga.com/x" }] }], /sec\.gov/],
    ["a timing in other words", [{ reports: [row("2026-10-20", "amc")] }], /a timing is/],
  ])("stops the build on %s", (_name, args, why) => {
    expect(() => read(...args)).toThrow(why);
  });
});

describe("the switch", () => {
  let dir;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "moves-"));
    mkdirSync(join(dir, "records"));
    mkdirSync(join(dir, "report-moves"));
    writeFileSync(join(dir, "report-moves/reports.json"), JSON.stringify({ EXMP: ENTRY }));
    writeFileSync(join(dir, "report-moves/answer.json"), JSON.stringify(ANSWER));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const get = (ticker, opts = {}, preview = "") => reportMovesFor(ticker, { env: { ANALYSIS_DATA_DIR: join(dir, "records"), ANALYSIS_PREVIEW: preview }, off: [], live: [], ...opts });

  it("off, a release draws no block", () => {
    expect(get("EXMP")).toBeNull();
  });

  it("on for a ticker, a release draws it", () => {
    expect(get("EXMP", { live: ["EXMP"] }).rows).toHaveLength(4);
  });

  it("a preview draws it before it is on, and nothing for a stock the list does not hold", () => {
    expect.soft(get("EXMP", {}, "1").rows).toHaveLength(4);
    expect.soft(get("OTHER", {}, "1")).toBeNull();
  });

  it("is off with the stock, and refuses a ticker switched on with no reports", () => {
    expect.soft(get("EXMP", { live: ["EXMP"], off: ["EXMP"] })).toBeNull();
    expect.soft(() => get("OTHER", { live: ["OTHER"] })).toThrow(/does not list it/);
  });
});

// The committed list, against the stock list: every page's stock has its reports, up to its last one, each
// linked on sec.gov. The moves themselves are checked when a page is built with them.
describe("the committed reports", () => {
  const reports = JSON.parse(readFileSync(new URL("../data/report-moves/reports.json", import.meta.url), "utf8"));

  it("lists four reports for each stock, the newest being its last report", () => {
    expect(Object.keys(reports).sort()).toEqual(STOCKS.map((s) => s.ticker).sort());
    for (const s of STOCKS) {
      const { reports: rows } = reports[s.ticker];
      expect.soft(rows, s.ticker).toHaveLength(4);
      expect.soft(rows[0].date, s.ticker).toBe(s.last.date);
    }
  });

  it("is a request the route takes: at most 40 reports, 8 a ticker, 20 days apart", () => {
    const asked = reportList(reports);
    expect(asked.length).toBeLessThanOrEqual(40);
    for (const s of STOCKS) {
      const days = asked.filter((a) => a.t === s.ticker).map((a) => Date.parse(a.date) / 86400000).sort((a, b) => a - b);
      expect.soft(days.length, s.ticker).toBeLessThanOrEqual(8);
      expect.soft(days.every((d, i) => !i || d - days[i - 1] >= 20), s.ticker).toBe(true);
    }
  });
});

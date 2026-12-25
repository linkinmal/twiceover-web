import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { refuseSurplus, reportList, reportMovesFor, stockMoves } from "./report-moves.mjs";

const url = (n) => `https://www.sec.gov/Archives/edgar/data/1/exmp-${n}.htm`;
const AFTER = "after the close";
const BEFORE = "before the open";
const row = (date, timing = AFTER, more = {}) => ({ date, timing, url: url(date), ...more });
const answerFor = (rows, more = {}) => ({ ok: true, kind: "past-moves", rows, rehearsal: false, ...more });
const moved = (date, pct, when = "amc", t = "EXMP") => ({ t, date, when, pct });

const ENTRY = { reports: [row("2026-10-20"), row("2026-07-16", BEFORE), row("2026-04-16", null), row("2026-01-20")] };
const ANSWER = answerFor([moved("2026-10-20", 9.4), moved("2026-07-16", 0, "bmo"), moved("2026-01-20", -2)]);
const read = (entry = ENTRY, answer = ANSWER) => stockMoves("EXMP", entry, answer);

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
    ["a report the answer lacks", [ENTRY, answerFor(ANSWER.rows.slice(1))], /2026-10-20: answer\.json has no move/],
    ["a move asked for the other side of the day", [ENTRY, answerFor([moved("2026-10-20", 9.4, "bmo"), ...ANSWER.rows.slice(1)])], /no move for it, after the close/],
    ["a move for a report marked as having no timing", [ENTRY, answerFor([...ANSWER.rows, moved("2026-04-16", 3)])], /marked as having none/],
    ["a move still marked as not in yet", [{ reports: [row("2026-10-20", AFTER, { pending: true })] }], /marked as having none/],
    ["the same report answered twice", [ENTRY, answerFor([...ANSWER.rows, moved("2026-10-20", 1)])], /2026-10-20/],
    ["a rehearsal's made-up prices", [ENTRY, answerFor(ANSWER.rows, { rehearsal: true })], /rehearsal/],
    ["a refusal in place of an answer", [ENTRY, { ok: false, why: ["x"] }], /not the price route's answer/],
    ["five reports", [{ reports: [...ENTRY.reports, row("2025-10-21")] }], /more than 4/],
    ["four reports and one missing", [{ ...ENTRY, missing: 1 }], /more than 4/],
    ["rows out of order", [{ reports: [...ENTRY.reports].reverse() }], /not older/],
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

describe("a line of the answer no report asks for", () => {
  it.each([
    ["a stock the list does not hold", moved("2026-10-20", 1, "amc", "OTHER")],
    ["a report the list no longer holds", moved("2025-10-21", 1)],
    ["a second line for one report", moved("2026-10-20", 9.4)],
  ])("stops the build: %s", (_name, extra) => {
    expect(() => refuseSurplus({ EXMP: ENTRY }, answerFor([...ANSWER.rows, extra]))).toThrow(`no report asks for: ${extra.t} ${extra.date}`);
  });
});


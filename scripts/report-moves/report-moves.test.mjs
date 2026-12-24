/**
 * The job's own steps, with SEC and the price job stood in for (stock-analyst-platform#4766): what it finds on each
 * morning of the first results week, what it adds, and what it leaves with a word for a person.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { judge } from "../../ci/check-site-data.mjs";
import { lateReports } from "../../ci/check-late-reports.mjs";
import { addReports, formatAnswer, formatReports, moveIn } from "../../src/report-count/add-reports.mjs";
import { COVERED } from "../../src/report-count/covered.mjs";
import { wholeData } from "../../test-fixtures/report-count/whole.mjs";
import { main as add } from "./add.mjs";
import { find, main as findMain } from "./find.mjs";
import { CONTACT, readFilings } from "./sec.mjs";

const BEFORE = "before the open";
const AFTER = "after the close";
const dir = mkdtempSync(join(tmpdir(), "report-moves-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const url = (t, n = 1) => `https://www.sec.gov/Archives/edgar/data/${COVERED[t].cik}/00000000002700000${n}/x.htm`;
const filing = (t, at, n) => ({ at, day: at.slice(0, 10), url: url(t, n) });
/** The week of 14 January 2027, as it might be filed: two banks before the open, Citigroup after it, one the evening. */
const WEEK = {
  ...Object.fromEntries(Object.keys(COVERED).map((t) => [t, []])),
  WFC: [filing("WFC", "2027-01-14T11:45:00.000Z")],
  C: [filing("C", "2027-01-14T14:52:00.000Z")],
  UAL: [filing("UAL", "2027-01-19T21:05:00.000Z")],
  TSLA: [filing("TSLA", "2027-01-04T14:05:00.000Z")],
  GS: [filing("GS", "2027-01-08T21:15:00.000Z", 1), filing("GS", "2027-01-14T12:30:00.000Z", 2)],
};
const { reports: REPORTS, answer: ANSWER } = wholeData();
const seen = (now) => Object.fromEntries(Object.entries(WEEK).map(([t, list]) => [t, list.filter((f) => f.at < now)]));
const on = (now, more = {}) => find({ reports: REPORTS, now: new Date(now), filings: { ...seen(now), ...more } });
const price = ({ t, date, when }, pct = 1.2) => ({ ok: true, kind: "past-moves", source: "Tiingo", rows: [{ t, date, when, pct }], rehearsal: false });

describe("what the morning run finds", () => {
  it("on Friday the 15th, the reports of Thursday before the open, Citigroup's on the day it announced among them", async () => {
    const { rows, look } = await on("2027-01-15T10:17:00Z");
    expect.soft(rows).toEqual([
      { t: "WFC", date: "2027-01-14", timing: BEFORE, when: "bmo", url: url("WFC") },
      { t: "C", date: "2027-01-14", timing: BEFORE, when: "bmo", url: url("C") },
      { t: "GS", date: "2027-01-14", timing: BEFORE, when: "bmo", url: url("GS", 2) },
    ]);
    expect.soft(look).toEqual([]);
  });

  it("on Thursday, nothing: the close is not final", async () => {
    const { rows, notes } = await on("2027-01-14T15:17:00Z");
    expect.soft(rows).toEqual([]);
    expect.soft(notes).toContain("WFC: its report of 2027-01-14 waits for a final close");
  });

  it("an evening report waits for the next session's close", async () => {
    expect.soft((await on("2027-01-20T10:17:00Z")).rows.map((r) => r.t)).not.toContain("UAL");
    expect.soft((await on("2027-01-21T10:17:00Z")).rows).toContainEqual({ t: "UAL", date: "2027-01-19", timing: AFTER, when: "amc", url: url("UAL") });
  });

  it("asks a person about an early word from Goldman while it is fresh, and passes over Tesla's deliveries", async () => {
    const early = await on("2027-01-09T10:17:00Z");
    expect.soft(early.look).toEqual(["GS: a results filing of 2027-01-08 is not in: it was filed after the close, and this stock does not report then"]);
    expect.soft(early.notes).toContain("TSLA: the filing of 2027-01-04 is not its report");
    expect.soft((await on("2027-01-12T10:17:00Z")).look, "not again on Tuesday").toEqual([]);
  });

  it("says so when SEC did not answer for one stock, and still finds the others", async () => {
    const { rows, look } = await on("2027-01-15T10:17:00Z", { AAPL: null });
    expect.soft(look).toEqual(["AAPL: SEC's list of its filings could not be read"]);
    expect.soft(rows).toHaveLength(3);
  });
});

describe("what goes in", () => {
  const rows = [{ t: "WFC", date: "2027-01-14", timing: BEFORE, when: "bmo", url: url("WFC") }, { t: "C", date: "2027-01-14", timing: BEFORE, when: "bmo", url: url("C") }];

  it("is the report and its move, with the oldest of the four out, and nothing else moved", () => {
    const got = addReports({ reports: REPORTS, answer: ANSWER }, rows, rows.map((r) => price(r)));
    expect.soft(got.unanswered).toEqual([]);
    expect.soft(got.reports.WFC).toEqual({ next: REPORTS.WFC.next, reports: [{ date: "2027-01-14", timing: BEFORE, url: url("WFC") }, ...REPORTS.WFC.reports.slice(0, 3)] });
    const others = (r) => Object.fromEntries(Object.entries(r).filter(([t]) => t !== "WFC" && t !== "C"));
    expect.soft(others(got.reports)).toEqual(others(REPORTS));
    expect.soft(got.answer.rows.map((r) => r.t), "each stock's moves stay in their place").toEqual(ANSWER.rows.map((r) => r.t));
    expect.soft(got.answer.rows.filter((r) => r.t === "WFC")).toEqual([{ t: "WFC", date: "2027-01-14", when: "bmo", pct: 1.2 }, ...ANSWER.rows.filter((r) => r.t === "WFC").slice(0, 3)]);
  });

  it("is one report when the price job answered for one", () => {
    const got = addReports({ reports: REPORTS, answer: ANSWER }, rows, [{ ok: false, why: ["no close"] }, price(rows[1])]);
    expect.soft([got.added, got.unanswered]).toEqual([[{ t: "C", date: "2027-01-14" }], [{ t: "WFC", date: "2027-01-14" }]]);
    expect.soft(got.reports.WFC).toEqual(REPORTS.WFC);
  });

  it.each([
    ["a rehearsal's", { ...price(rows[0]), rehearsal: true }],
    ["one for another day", price({ ...rows[0], date: "2027-01-13" })],
    ["one for the other side of the day", price({ ...rows[0], when: "amc" })],
    ["one for another stock", price({ ...rows[0], t: "GS" })],
    ["one with more than was asked", { ...price(rows[0]), rows: [...price(rows[0]).rows, ...price(rows[1]).rows] }],
    ["a refusal", { ok: false, why: ["x"] }],
    ["nothing", null],
  ])("is never %s answer", (_name, answer) => {
    expect(moveIn(answer, rows[0])).toBeNull();
  });

  it("completes a row a person placed, and leaves the rest of that stock's list alone", () => {
    const placed = structuredClone({ reports: REPORTS, answer: ANSWER });
    placed.reports.C.reports = [{ date: "2027-01-14", timing: BEFORE, url: url("C"), pending: true }, ...REPORTS.C.reports.slice(0, 3)];
    placed.answer.rows = placed.answer.rows.filter((r) => !(r.t === "C" && r.date === "2026-01-14"));
    const got = addReports(placed, [rows[1]], [price(rows[1])]);
    expect(got).toMatchObject(addReports({ reports: REPORTS, answer: ANSWER }, [rows[1]], [price(rows[1])]));
  });

  it("is written a report a line, and a file nobody changed comes out as it went in", () => {
    const text = '{\n  "WFC": {\n    "next": { "announced": false, "source": "https://x" },\n    "missing": 1,\n    "reports": [\n      { "date": "2026-10-13", "timing": null },\n      { "date": "2026-07-14", "timing": null }\n    ]\n  }\n}\n';
    expect(formatReports(JSON.parse(text))).toBe(text);
  });
});

describe("the two commands, one after the other", () => {
  const data = join(dir, "data");
  const at = (name) => join(dir, name);
  const write = () => {
    mkdirSync(join(data, "report-moves"), { recursive: true });
    writeFileSync(join(data, "report-moves/reports.json"), formatReports(REPORTS));
    writeFileSync(join(data, "report-moves/answer.json"), formatAnswer(ANSWER));
  };
  const now = new Date("2027-01-15T10:17:00Z");
  const run = (found, answers, log = () => {}) => {
    writeFileSync(at("found.json"), JSON.stringify(found));
    writeFileSync(at("answers.json"), JSON.stringify(answers));
    rmSync(at("message.txt"), { force: true });
    add(["--found", at("found.json"), "--answers", at("answers.json"), "--data", data, "--message", at("message.txt"), "--look", at("look.txt")], { log });
    return { message: existsSync(at("message.txt")) ? readFileSync(at("message.txt"), "utf8") : null, look: readFileSync(at("look.txt"), "utf8") };
  };

  it("take a week's reports from SEC's list to data the judge passes, with only our words printed", async () => {
    write();
    const lines = [];
    await findMain(["--out", at("found.json"), "--data", data], { now, read: async () => seen(now.toISOString()), log: (l) => lines.push(l) });
    const found = JSON.parse(readFileSync(at("found.json"), "utf8"));
    expect.soft(run(found, found.rows.map((r) => price(r)), (l) => lines.push(l))).toEqual({ message: "Report moves: WFC 2027-01-14, C 2027-01-14, GS 2027-01-14\n", look: "" });
    expect.soft(judge(data, now).failures).toEqual([]);
    expect.soft(lines.join("\n")).not.toMatch(/tiingo|1\.2/i);
    // Run again, it finds nothing more: the reports are in.
    await findMain(["--out", at("again.json"), "--data", data], { now, read: async () => seen(now.toISOString()), log: () => {} });
    expect.soft(JSON.parse(readFileSync(at("again.json"), "utf8"))).toEqual({ rows: [], look: [] });
  });

  it("change nothing when there is nothing to add, and ask for no commit", () => {
    write();
    expect.soft(run({ rows: [], look: [] }, [])).toEqual({ message: null, look: "" });
    expect.soft(readFileSync(join(data, "report-moves/reports.json"), "utf8")).toBe(formatReports(REPORTS));
  });

  it("put a person's edit back in the files' one form, and call it spacing", () => {
    write();
    writeFileSync(join(data, "report-moves/answer.json"), JSON.stringify(ANSWER));
    expect.soft(run({ rows: [], look: [] }, []).message).toBe("Spacing only\n");
    expect.soft(readFileSync(join(data, "report-moves/answer.json"), "utf8")).toBe(formatAnswer(ANSWER));
  });

  it("add what was answered, and leave the rest and every odd filing for a person", () => {
    write();
    const row = (t) => ({ t, date: "2027-01-14", timing: BEFORE, when: "bmo", url: url(t) });
    expect(run({ rows: [row("WFC"), row("C")], look: ["GS: look here"] }, [{ ok: false, why: ["x"] }, price(row("C"))])).toEqual({
      message: "Report moves: C 2027-01-14\n",
      look: "GS: look here\nWFC: the price job gave no move for its report of 2027-01-14\n",
    });
  });

  it("refuse found reports that are not in the form find writes", () => {
    expect(() => run({ rows: [{ t: "$(x)", date: "2027-01-14" }], look: [] }, [])).toThrow(/not in the form/);
  });
});

describe("the late check", () => {
  it("names each report that is out and not in after three sessions, and none before", () => {
    const late = (now) => lateReports({ reports: REPORTS, filings: seen(now), now: new Date(now) });
    expect.soft(late("2027-01-19T12:47:00Z")).toEqual([]);
    const by20 = late("2027-01-20T12:47:00Z").map((l) => l.split(":")[0]);
    expect.soft(by20).toEqual(expect.arrayContaining(["WFC", "C", "GS"]));
  });

  it("does not need SEC's list to see an announced report that never came in", () => {
    const got = lateReports({ reports: { WFC: REPORTS.WFC }, filings: { WFC: null }, now: new Date("2027-01-20T12:47:00Z") });
    expect(got).toEqual(["WFC: the company announced a report for 2027-01-14, and none is in the data"]);
  });
});

describe("reading SEC's lists", () => {
  const recent = { form: [], items: [], acceptanceDateTime: [], accessionNumber: [], primaryDocument: [] };
  const wait = async () => {};

  it("declares the product's contact, asks for each company by its own number, and tries a refusal again", async () => {
    const calls = [];
    const fetch = async (address, init) => {
      calls.push([address, init.headers["User-Agent"]]);
      const cik = Number(/CIK(\d{10})\.json$/.exec(address)[1]);
      return calls.length === 1 ? new Response("no", { status: 403 }) : Response.json({ cik: String(cik), filings: { recent } });
    };
    expect.soft(await readFilings(["WFC", "C"], { fetch, wait })).toEqual({ WFC: [], C: [] });
    expect.soft(calls).toEqual(["0000072971", "0000072971", "0000831001"].map((n) => [`https://data.sec.gov/submissions/CIK${n}.json`, CONTACT]));
  });

  it("gives up on one after three tries, and on it alone", async () => {
    let tries = 0;
    const fetch = async (address) => {
      if (!address.includes("0000072971")) return Response.json({ cik: "831001", filings: { recent } });
      tries += 1;
      throw new Error("down");
    };
    expect.soft(await readFilings(["WFC", "C"], { fetch, wait })).toEqual({ WFC: null, C: [] });
    expect.soft(tries).toBe(3);
  });
});

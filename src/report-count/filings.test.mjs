/**
 * Which filing is the report, tried on real ones: test-fixtures/report-count/sec-filings.json holds every results
 * filing (8-K, Item 2.02) SEC lists since January 2025 for the 31 stocks, read on 24 December 2026, and the day and
 * timing people had checked for each one's last four reports.
 */
import { describe, expect, it } from "vitest";
import FIXTURE from "../../test-fixtures/report-count/sec-filings.json" with { type: "json" };
import { addDays, nyDate, nyMinutes } from "../analysis/time.mjs";
import { COVERED } from "./covered.mjs";
import { AFTER, BEFORE, closeDayOf, isFinal, lateReason, placeReport, resultsFilings, sideOf } from "./filings.mjs";

const URL = "https://www.sec.gov/Archives/edgar/data/1/000000000026000001/x.htm";
const row = (date, timing, more = {}) => ({ date, timing, url: URL, ...more });
const listOf = (cik, rows) => ({
  cik: String(cik).padStart(10, "0"),
  filings: { recent: { form: rows.map((r) => r[0]), items: rows.map((r) => r[1]), acceptanceDateTime: rows.map((r) => r[2]), accessionNumber: rows.map((r) => r[3]), primaryDocument: rows.map((r) => r[4]) } },
});
const REAL = Object.fromEntries(Object.entries(FIXTURE).map(([t, { held, filings }]) => [t, { held, filings: resultsFilings(listOf(COVERED[t].cik, filings), COVERED[t].cik) }]));
const HELD = Object.entries(REAL).flatMap(([t, { held }]) => held.map(([date, timing]) => ({ t, date, timing })));
const until = (t, day) => REAL[t].filings.filter((f) => f.day <= day);
/** The four before a report, a quarter apart, so that only what the filing itself says is on trial. */
const before = (date, timing) => [91, 182, 273, 364].map((d) => row(addDays(date, -d), timing));
const NOT_ANNOUNCED = { announced: false, source: URL };
const isOther = (t, f) => !REAL[t].held.some(([d]) => d === f.day) && f.day >= "2026-01-01";

describe("SEC's time field is UTC", () => {
  // Read as New York time, both would be inside the session.
  it.each([
    ["in winter", "2026-01-13T11:45:12.000Z", 6 * 60 + 45, BEFORE],
    ["in summer", "2026-07-14T10:31:10.000Z", 6 * 60 + 31, BEFORE],
    ["in winter, after the close", "2026-01-22T21:03:00.000Z", 16 * 60 + 3, AFTER],
    ["in summer, after the close", "2026-07-16T20:05:00.000Z", 16 * 60 + 5, AFTER],
  ])("%s", (_name, at, minutes, side) => {
    expect.soft(nyMinutes(at)).toBe(minutes);
    expect.soft(sideOf(at)).toBe(side);
  });

  it("the session itself is neither side, to the minute", () => {
    expect(["2026-01-13T14:29:59Z", "2026-01-13T14:30:00Z", "2026-01-13T20:59:59Z", "2026-01-13T21:00:00Z"].map(sideOf)).toEqual([BEFORE, null, null, AFTER]);
  });

  it("a filing late in the evening is that evening's, not the next day's", () => {
    expect(resultsFilings(listOf(1, [["8-K", "2.02", "2026-01-29T01:30:00.000Z", "0000000001-26-000001", "a.htm"]]), 1)[0].day).toBe("2026-01-28");
  });
});

describe("the 124 reports people had checked", () => {
  it("each have a results filing on their day", () => {
    expect.soft(HELD).toHaveLength(124);
    for (const { t, date } of HELD) expect.soft(REAL[t].filings.some((f) => f.day === date), `${t} ${date}`).toBe(true);
  });

  it("120 are placed by the clock and last year's day; Citigroup's four, filed after the open, are left for a person", () => {
    const got = HELD.map(({ t, date, timing }) => ({ t, date, timing, ...placeReport({ next: NOT_ANNOUNCED, reports: before(date, timing) }, until(t, date)) }));
    const placed = got.filter((g) => g.row);
    expect.soft(placed).toHaveLength(120);
    for (const g of placed) expect.soft([g.row.date, g.row.timing], g.t).toEqual([g.date, g.timing]);
    expect.soft(got.filter((g) => !g.row).map((g) => [g.t, g.look.at(-1).day, g.look.at(-1).why])).toEqual(
      REAL.C.held.map(([d]) => ["C", d, "it was filed while the market was open"]),
    );
  });

  it("all 124 are placed where the company had announced the day and its timing, each with that company's own filing", () => {
    for (const { t, date, timing } of HELD) {
      const { row: r } = placeReport({ next: { announced: true, date, timing, source: URL }, reports: before(date, timing) }, until(t, date));
      expect.soft([r?.date, r?.timing], `${t} ${date}`).toEqual([date, timing]);
      expect.soft(r?.url, `${t} ${date}`).toMatch(new RegExp(`^https://www\\.sec\\.gov/Archives/edgar/data/${COVERED[t].cik}/\\d{18}/[\\w.-]+\\.htm$`));
    }
  });

  it("Citigroup's day alone is not enough: with no timing announced, a filing in the session is left", () => {
    const [date, timing] = REAL.C.held[0];
    expect(placeReport({ next: { announced: true, date, timing: null, source: URL }, reports: before(date, timing) }, until("C", date)).row).toBeNull();
  });
});

describe("with the real reports of the year before, and nothing announced", () => {
  it("23 of 24 autumn reports are placed; UnitedHealth's moved by two weeks and is left for a person", () => {
    const left = [];
    let tried = 0;
    for (const [t, { held, filings }] of Object.entries(REAL)) {
      const [[date, timing], ...prior] = held;
      const yearAgo = filings.find((f) => f.day < "2025-12-01" && f.day > "2025-09-25" && sideOf(f.at) === timing);
      if (!yearAgo) continue;
      tried += 1;
      const got = placeReport({ next: NOT_ANNOUNCED, reports: [...prior, [yearAgo.day, timing]].map(([d, when]) => row(d, when)) }, until(t, date));
      if (got.row) expect.soft(got.row.date, t).toBe(date);
      else left.push([t, got.look.at(-1).why]);
    }
    expect.soft(tried).toBe(24);
    expect.soft(left).toEqual([["UNH", "it is not within a week of the same report last year"]]);
  });
});

describe("the seven results filings of the year that were not the report", () => {
  const others = Object.entries(REAL).flatMap(([t, { filings }]) => filings.filter((f) => isOther(t, f)).map((f) => [t, f.day, f]));

  it("are Tesla's four delivery counts and an early word from IBM, Goldman and Intuitive Surgical", () => {
    expect(others.map(([t, d]) => `${t} ${d}`)).toEqual(["ISRG 2026-01-14", "GS 2026-01-08", "TSLA 2026-01-02", "TSLA 2026-04-02", "TSLA 2026-07-02", "TSLA 2026-10-02", "IBM 2026-07-14"]);
  });

  it.each(others)("%s %s is not taken for it, a day announced or not", (t, day, filing) => {
    const [next, timing] = REAL[t].held.filter(([d]) => d > day).at(-1);
    const reports = before(next, timing);
    expect.soft(placeReport({ next: NOT_ANNOUNCED, reports }, [filing]).row).toBeNull();
    expect.soft(placeReport({ next: { announced: true, date: next, timing, source: URL }, reports }, [filing])).toEqual({ row: null, look: [], other: [{ day }] });
  });

  it("an early word within the week is one test of the two, so a person hears of it", () => {
    const [date, timing] = ["2027-01-14", BEFORE];
    const early = { at: "2027-01-08T21:15:00.000Z", day: "2027-01-08", url: URL };
    expect(placeReport({ next: NOT_ANNOUNCED, reports: before(date, timing) }, [early])).toEqual({ row: null, look: [{ day: "2027-01-08", why: "it was filed after the close, and this stock does not report then" }], other: [] });
  });
});

describe("what it will not guess", () => {
  const NEXT = { announced: true, date: "2027-01-14", timing: BEFORE, source: URL };
  const reports = [row("2026-10-13", BEFORE), row("2026-07-14", BEFORE), row("2026-04-14", BEFORE), row("2026-01-13", BEFORE)];
  const at = (day, clock = "11:45") => ({ at: `${day}T${clock}:00.000Z`, day, url: URL });
  const place = (more = {}, filings = [at("2027-01-14")]) => placeReport({ next: NEXT, reports, ...more }, filings);

  it("places the report as announced", () => {
    expect(place().row).toEqual({ date: "2027-01-14", timing: BEFORE, url: URL });
  });

  it.each([
    ["a day other than the announced one", {}, [at("2027-01-13")], "the company announced 2027-01-14"],
    ["the other side of the day it announced", {}, [at("2027-01-14", "21:30")], "it was filed after the close, and this stock does not report then"],
    ["a stock that has reported on both sides", { reports: [row("2026-10-13", AFTER), ...reports.slice(1)] }, undefined, "it was filed before the open, and this stock does not report then"],
    ["a list with a report missing", { reports: reports.slice(0, 3), missing: 1 }, undefined, "its last four reports are not all in the data"],
    ["two filings that fit on different days", { next: NOT_ANNOUNCED }, [at("2027-01-12"), at("2027-01-14")], "more than one filing fits"],
    ["an announced report when the one before it never came in", { next: { ...NEXT, date: "2027-04-13" } }, [at("2027-04-13", "10:45")], "a report before it is missing from the data"],
  ])("%s", (_name, more, filings, why) => {
    const got = place(more, filings);
    expect.soft(got.row).toBeNull();
    expect.soft(got.look[0].why).toBe(why);
  });

  it("takes the first of two filings on the report's day", () => {
    const second = { ...at("2027-01-14", "12:30"), url: `${URL}l` };
    expect(place({}, [at("2027-01-14"), second]).row.url).toBe(URL);
  });

  it("does not take a filing twice, nor an old one", () => {
    expect(place({ reports: [row("2027-01-14", BEFORE), ...reports.slice(0, 3)] })).toEqual({ row: null, look: [], other: [] });
  });

  it("takes a row a person placed as it is, whatever the filing's clock", () => {
    expect(place({ reports: [row("2027-01-14", BEFORE, { pending: true }), ...reports.slice(0, 3)] }, []).row).toEqual({ date: "2027-01-14", timing: BEFORE, url: URL });
    expect(place({ reports: [row("2027-01-14", null, { pending: true }), ...reports.slice(0, 3)] }, []).row).toBeNull();
  });
});

describe("SEC's list, read", () => {
  const good = ["8-K", "2.02,9.01", "2026-10-13T10:30:38.000Z", "0001628280-26-065582", "jpm-20261013.htm"];
  const read = (rows, cik = 19617) => resultsFilings(listOf(19617, rows), cik);

  it("keeps a results 8-K and nothing else, an amended one included", () => {
    expect.soft(read([good])).toEqual([{ at: good[2], day: "2026-10-13", url: "https://www.sec.gov/Archives/edgar/data/19617/000162828026065582/jpm-20261013.htm" }]);
    expect.soft(read([["8-K/A", ...good.slice(1)], ["10-Q", ...good.slice(1)], ["8-K", "5.02,9.01", ...good.slice(2)], ["8-K", "12.02", ...good.slice(2)]])).toEqual([]);
  });

  it.each([
    ["another company's list", () => read([good], 70858)],
    ["a document name that climbs", () => read([[...good.slice(0, 4), "../../x.htm"]])],
    ["a document name with markup", () => read([[...good.slice(0, 4), 'x.htm"><script>']])],
    ["an accession number of another form", () => read([[...good.slice(0, 3), "1", good[4]]])],
    ["a time with no zone", () => read([[...good.slice(0, 2), "2026-10-13T10:30:38", ...good.slice(3)]])],
    ["something that is not a list", () => resultsFilings({ cik: 19617 }, 19617)],
  ])("refuses %s", (_name, run) => {
    expect(run).toThrow(/SEC's list/);
  });
});

describe("when a move can be asked for", () => {
  it("is once the close that completes it is final, at 20:00 in New York", () => {
    expect.soft(closeDayOf(row("2027-01-14", BEFORE))).toBe("2027-01-14");
    // Friday's evening report ends its move on Tuesday: Monday 18 January is a holiday.
    expect.soft(closeDayOf(row("2027-01-15", AFTER))).toBe("2027-01-19");
    expect.soft(isFinal("2027-01-14", new Date("2027-01-15T00:59:00Z"))).toBe(false);
    expect.soft(isFinal("2027-01-14", new Date("2027-01-15T01:00:00Z"))).toBe(true);
    expect.soft(isFinal("2027-01-15", new Date("2027-01-15T10:17:00Z"))).toBe(false);
  });
});

describe("a report that is late", () => {
  const NEXT = { announced: true, date: "2027-01-14", timing: BEFORE, source: URL };
  const reports = [row("2026-10-13", BEFORE), row("2026-07-14", BEFORE), row("2026-04-14", BEFORE), row("2026-01-13", BEFORE)];
  const at = (day, { next = NEXT, r = null, list = reports } = {}) => lateReason({ next, reports: list }, r, new Date(`${day}T12:47:00Z`));

  it("is one three sessions past the close of its move, whether it was found or only announced", () => {
    const found = row("2027-01-14", BEFORE);
    // 15 and 19 January, then the 20th: the 18th is a holiday.
    expect.soft([at("2027-01-19", { r: found }), at("2027-01-19")]).toEqual([null, null]);
    expect.soft(at("2027-01-20", { r: found })).toMatch(/2027-01-14 report is out/);
    expect.soft(at("2027-01-20")).toMatch(/announced a report for 2027-01-14/);
    expect.soft(nyDate(new Date("2027-01-20T12:47:00Z"))).toBe("2027-01-20");
  });

  it("is said of an unannounced one once a week past last year's day is over", () => {
    // 13 January and 364 days is the 12th; a week on, the 19th; its close the 20th; three sessions, the 25th.
    expect.soft(at("2027-01-22", { next: NOT_ANNOUNCED })).toBeNull();
    expect.soft(at("2027-01-25", { next: NOT_ANNOUNCED })).toMatch(/by 2027-01-19 going by last year/);
  });

  it("is not said once the report is in, though its announced date is still stored", () => {
    expect(at("2027-02-10", { list: [row("2027-01-14", BEFORE), ...reports.slice(0, 3)] })).toBeNull();
  });
});

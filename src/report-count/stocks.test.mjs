/**
 * The committed list takes a new report as each company files one, with nobody present (stock-analyst-platform#4766).
 * So what is read from it here is only what stays true whatever it holds; a real date or name is stated on the fixed
 * copy in test-fixtures/report-count/.
 */
import { describe, expect, it } from "vitest";
import { HELD } from "../../test-fixtures/report-count/held.mjs";
import answer from "../data/report-moves/answer.json" with { type: "json" };
import reports from "../data/report-moves/reports.json" with { type: "json" };
import { stockMoves } from "../analysis/report-moves.mjs";
import { DATES_READ, STOCKS } from "../analysis/stocks.mjs";
import { isDay } from "../analysis/time.mjs";
import { countPastMoves } from "./count.mjs";
import { COVERED } from "./covered.mjs";
import { countStocks } from "./stocks.mjs";

const all = countStocks();
const paged = STOCKS.map((s) => s.ticker);
const only = Object.keys(reports).filter((t) => !paged.includes(t));
const weekday = (day) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

describe("the stocks a count can be asked about", () => {
  it("are every stock in the list of reports, the ten with pages among them", () => {
    expect.soft(all.map((s) => s.symbol)).toEqual(Object.keys(COVERED).sort());
    expect.soft(paged.every((t) => reports[t])).toBe(true);
    expect.soft(all).toHaveLength(31);
    expect.soft(reports.HOOD).toBeUndefined();
  });

  it("carry the moves the stock pages would draw, each joined to its own report", () => {
    for (const s of all) {
      const rows = stockMoves(s.symbol, reports[s.symbol], answer, null).rows;
      expect.soft(s.reports.map((r) => [r.date, r.move]), s.symbol).toEqual(rows.map((r) => [r.date, r.move]));
      expect.soft(s.reports.length + s.missing, s.symbol).toBe(4);
    }
  });

  it("take a paged stock's name from the stock list, and hold neither its name nor its next report beside the reports", () => {
    for (const s of STOCKS) {
      expect.soft(all.find((x) => x.symbol === s.ticker).company, s.ticker).toBe(s.company);
      expect.soft(Object.keys(reports[s.ticker]).filter((k) => k === "company" || k === "next"), s.ticker).toEqual([]);
    }
  });

  it("each have a next report that is announced, with a day no earlier than its last one, or is not announced", () => {
    for (const s of all) {
      if (s.next.announced) {
        // The same day: the report is in, and the next one is not announced yet.
        expect.soft(isDay(s.next.date) && weekday(s.next.date) && s.next.date >= s.reports[0].date, s.symbol).toBe(true);
        expect.soft(["before the open", "after the close", null], s.symbol).toContain(s.next.timing);
      } else {
        expect.soft(s.next.date, s.symbol).toBeUndefined();
        expect.soft(s.next.checkedOn === undefined || isDay(s.next.checkedOn), s.symbol).toBe(true);
      }
    }
  });

  it("read as not announced once the report the date was for is in, with nothing said of an announcement", () => {
    const after = Object.fromEntries(
      Object.entries(HELD.reports).map(([t, e]) => [t, { ...e, reports: [{ ...e.reports[0], date: "2027-01-14" }, ...e.reports.slice(0, 3)] }]),
    );
    for (const s of countStocks({ ...HELD, reports: after })) expect.soft(s.next, s.symbol).toEqual({ announced: false });
  });

  it("have a name for each stock with no page, from the list on this side and not from the data", () => {
    for (const t of only) expect.soft(all.find((s) => s.symbol === t).company, t).toBe(COVERED[t].company);
    expect.soft(only.map((t) => COVERED[t].company).every((c) => typeof c === "string" && c)).toBe(true);
    expect.soft(paged.map((t) => COVERED[t]).every((c) => c.cik && !("company" in c)), "a paged stock is named once").toBe(true);
    expect.soft(countStocks({ ...HELD, reports: { ...HELD.reports, MS: { ...HELD.reports.MS, company: "Buy now" } } }).find((s) => s.symbol === "MS").company).toBe("Morgan Stanley");
  });

  it("say when an unannounced date was looked for, and claim nothing where the company's page was not read", () => {
    const next = Object.fromEntries(countStocks(HELD).map((s) => [s.symbol, s.next]));
    expect(next).toEqual({
      BLK: { announced: false, checkedOn: "2026-12-24" },
      DAL: { announced: false, checkedOn: "2026-12-22" },
      GS: { announced: false },
      ISRG: { announced: false },
      JPM: { announced: true, date: "2027-01-14", timing: "before the open" },
      MS: { announced: true, date: "2027-01-14", timing: "before the open" },
    });
  });

  it("uses a short name only where it names one company", () => {
    const short = Object.fromEntries(all.filter((s) => s.short !== s.company).map((s) => [s.symbol, s.short]));
    expect(short).toEqual({ DAL: "Delta", JPM: "JPMorgan", SOFI: "SoFi", UNH: "UnitedHealth" });
  });

  it("each answer a plain trade at any of them", () => {
    for (const stock of all) {
      const r = countPastMoves({ stock, price: 100, trade: { kind: "long-call", strikes: [101], net: 1 }, expiration: "2099-01-16", today: "2026-12-24" });
      expect.soft([r.state, r.measured], stock.symbol).toEqual(["count", stock.reports.filter((x) => x.move !== null).length]);
    }
  });

  it("serialize without the word a tool page's script may not carry, so a page can print them for its script", () => {
    expect(JSON.stringify(all)).not.toMatch(/ticker/i);
  });
});

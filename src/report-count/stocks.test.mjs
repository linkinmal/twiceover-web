import { describe, expect, it } from "vitest";
import answer from "../data/report-moves/answer.json" with { type: "json" };
import reports from "../data/report-moves/reports.json" with { type: "json" };
import { stockMoves } from "../analysis/report-moves.mjs";
import { DATES_READ, STOCKS } from "../analysis/stocks.mjs";
import { isDay } from "../analysis/time.mjs";
import { countPastMoves } from "./count.mjs";
import { countStocks } from "./stocks.mjs";

const all = countStocks();
const paged = STOCKS.map((s) => s.ticker);
const only = Object.keys(reports).filter((t) => !paged.includes(t));
const weekday = (day) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

describe("the stocks a count can be asked about", () => {
  it("are every stock in the list of reports, the ten with pages among them", () => {
    expect.soft(all.map((s) => s.symbol)).toEqual(Object.keys(reports).sort());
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

  it("take a paged stock's name and next report from the stock list, and hold neither twice", () => {
    for (const s of STOCKS) {
      const got = all.find((x) => x.symbol === s.ticker);
      expect.soft(got.company, s.ticker).toBe(s.company);
      const unannounced = s.next.unread ? { announced: false } : { announced: false, checkedOn: DATES_READ };
      expect.soft(got.next, s.ticker).toEqual(s.next.announced ? { announced: true, date: s.next.date, timing: s.next.timing } : unannounced);
      expect.soft(Object.keys(reports[s.ticker]).filter((k) => k === "company" || k === "next"), s.ticker).toEqual([]);
    }
  });

  it("each have a next report that is announced, with a day after its last one, or is not announced", () => {
    for (const s of all) {
      if (s.next.announced) {
        expect.soft(isDay(s.next.date) && weekday(s.next.date) && s.next.date > s.reports[0].date, s.symbol).toBe(true);
        expect.soft(["before the open", "after the close", null], s.symbol).toContain(s.next.timing);
      } else {
        expect.soft(s.next.date, s.symbol).toBeUndefined();
        expect.soft(s.next.checkedOn === undefined || isDay(s.next.checkedOn), s.symbol).toBe(true);
      }
    }
  });

  it("have, for each stock with no page, a name and where its next date was read", () => {
    for (const t of only) {
      const { company, next } = reports[t];
      expect.soft(typeof company === "string" && company.length > 0, t).toBe(true);
      expect.soft(next.source.startsWith("https://"), t).toBe(true);
      if (!next.announced) expect.soft(next.date, t).toBeUndefined();
    }
  });

  it("claim nothing about an announcement where the company's page was not read", () => {
    const claimless = all.filter((s) => !s.next.announced && !s.next.checkedOn).map((s) => s.symbol);
    expect(claimless).toEqual(["GS", "ISRG"]);
  });

  it("uses a short name only where it names one company", () => {
    const short = Object.fromEntries(all.filter((s) => s.short !== s.company).map((s) => [s.symbol, s.short]));
    expect(short).toEqual({ DAL: "Delta", JPM: "JPMorgan", SOFI: "SoFi", UNH: "UnitedHealth" });
  });

  it("each answer a plain trade at any of them", () => {
    for (const stock of all) {
      const r = countPastMoves({ stock, price: 100, trade: { kind: "long-call", strikes: [101], net: 1 }, expiration: "2027-03-19", today: "2026-12-24" });
      expect.soft([r.state, r.measured], stock.symbol).toEqual(["count", 4]);
    }
  });

  it("serialize without the word a tool page's script may not carry, so a page can print them for its script", () => {
    expect(JSON.stringify(all)).not.toMatch(/ticker/i);
  });
});

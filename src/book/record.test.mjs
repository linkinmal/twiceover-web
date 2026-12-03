import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import { addTradingDays, isTradingDay, newYorkDay } from "./trading-days.mjs";
import {
  CARRIED_IN_TEXT,
  closeText,
  dueDate,
  entryPriceText,
  exitRuleText,
  parseBook,
  publicRows,
  rollOutText,
  structureText,
  waitingTrades,
} from "./record.mjs";

// Rows as Growth's ledger holds them (stock-analyst-platform ai-team/growth/book/ledger.json, 2026-12-03).
const MP = { date: "2026-12-02", t: "MP", event: "entry", kind: "bull call", lo: 40, hi: 50, exp: "2027-03-19", unit: 3.4, target: 4.42, targetPct: 30, exit: { op: "<", level: 33.74 }, analysis: "2026-12-02", near: ["2026-12-16", 43.35], mid: ["2027-03-05", 46.62], far: ["2027-06-04", 49.07], public: "2026-12-16" };
const CRDO = { date: "2026-12-02", t: "CRDO", event: "roll", kind: "bull call", lo: 130, hi: 160, exp: "2027-06-17", unit: 7.46, target: 9.7, targetPct: 30, exit: { op: "<", level: 86.49 }, analysis: "2026-12-02", near: ["2026-12-16", 105], mid: ["2027-03-05", 131], far: ["2027-06-04", 149], public: "2026-12-16", out: 6.96, in: 8.95, result: -1.99, outCarriedIn: true };
const SMCI = { date: "2026-12-02", t: "SMCI", event: "exit", carriedIn: true, public: "2026-12-16" };
const EXIT = { date: "2026-12-03", t: "VRT", event: "exit", kind: "bull call", lo: 180, hi: 230, exp: "2027-06-17", out: 21.1, in: 19.6, entered: "2026-11-30", result: 1.5, pctOfRisk: 8 };
const book = (rows, waiting = []) => parseBook({ opened: "2026-12-02", waiting, rows });
const row = (date, t = "MP") => ({ ...MP, date, t, public: undefined });

describe("the trading calendar", () => {
  it("counts ten trading days from the record's first fills to 16 December 2026, the date the room's listing promises", () => {
    expect(addTradingDays("2026-12-02", 10)).toBe("2026-12-16");
  });

  it("skips weekends and full closures", () => {
    expect(isTradingDay("2026-12-25")).toBe(false);
    expect(isTradingDay("2026-12-24")).toBe(true); // a half day is a session
    expect(addTradingDays("2026-12-18", 5)).toBe("2026-12-28");
    expect(addTradingDays("2027-03-25", 1)).toBe("2027-03-29"); // Good Friday 2027
    expect(addTradingDays("2027-06-17", 1)).toBe("2027-06-21"); // Juneteenth observed on Friday the 18th
  });

  it("refuses a day outside the calendar instead of guessing", () => {
    expect(() => addTradingDays("2028-12-29", 10)).toThrow(/outside the trading calendar/);
    expect(() => addTradingDays("2026-02-30", 1)).toThrow(/not a YYYY-MM-DD day/);
  });

  it("reads the build's day in New York, not UTC", () => {
    expect(newYorkDay(new Date("2026-12-16T03:00:00Z"))).toBe("2026-12-15");
    expect(newYorkDay(new Date("2026-12-16T12:07:00Z"))).toBe("2026-12-16");
  });
});

describe("the ten-trading-day rule, enforced on the build's own day", () => {
  it("leaves out a row filled nine trading days ago and shows one filled ten trading days ago", () => {
    const today = "2026-12-16";
    expect(addTradingDays("2026-12-03", 9)).toBe(today);
    const b = book([row("2026-12-02", "MP"), row("2026-12-03", "OKTA")]);
    expect(publicRows(b, today).map((r) => r.t)).toEqual(["MP"]);
    expect(waitingTrades(b, today)).toEqual({ count: 1, next: "2026-12-17" });
  });

  it("shows nothing the day before a row is due, even when the file already holds it", () => {
    const b = book([row("2026-12-02")]);
    expect(publicRows(b, "2026-12-15")).toEqual([]);
    expect(waitingTrades(b, "2026-12-15")).toEqual({ count: 1, next: "2026-12-16" });
  });

  it("does not trust the file's own public date: the fill date decides", () => {
    expect(() => book([{ ...MP, public: "2026-12-10" }])).toThrow(/says public on 2026-12-10, the site's calendar says 2026-12-16/);
  });

  it("lists newest fill first and keeps the file's order within a day", () => {
    const b = book([SMCI, MP, EXIT, CRDO]);
    expect(publicRows(b, "2027-01-30").map((r) => r.t)).toEqual(["VRT", "SMCI", "MP", "CRDO"]);
  });

  it("counts waiting fills and names the first day one joins", () => {
    const b = book([], ["2026-12-03", "2026-12-02", "2026-12-02"]);
    expect(waitingTrades(b, "2026-12-04")).toEqual({ count: 3, next: "2026-12-16" });
    expect(waitingTrades(book([]), "2026-12-04")).toEqual({ count: 0, next: null });
  });
});

describe("the data contract", () => {
  it("accepts the ledger's rows as they are", () => {
    expect(() => book([SMCI, MP, CRDO, EXIT])).not.toThrow();
  });

  it("refuses any key it does not name, so a size or an account figure cannot ride along", () => {
    for (const extra of [{ qty: 3 }, { orderId: "123" }, { account: "U1" }, { note: "free text" }]) {
      expect(() => book([{ ...MP, ...extra }])).toThrow(/Unrecognized key/);
    }
    expect(() => parseBook({ opened: "2026-12-02", waiting: [], rows: [], netLiq: 1 })).toThrow(/Unrecognized key/);
  });

  it("refuses an entry without its projection or its exit level, and a date before the record opened", () => {
    const { near, ...noNear } = MP;
    expect(() => book([noNear])).toThrow(/near is required on an entry/);
    const { exit, ...noExit } = MP;
    expect(() => book([noExit])).toThrow(/exit is required on an entry/);
    expect(() => book([], ["2026-11-30"])).toThrow(/before the record opened/);
  });

  it("holds no row in the committed file that is not yet due today, because this repository is public", () => {
    const committed = parseBook(JSON.parse(readFileSync(new URL("../data/book.json", import.meta.url), "utf8")));
    const today = newYorkDay(new Date());
    const early = committed.rows.filter((r) => dueDate(r.date) > today).map((r) => `${r.t} ${r.date}`);
    expect(early, "a row in src/data/book.json before its public day is already public in git").toEqual([]);
  });
});

describe("the words", () => {
  it("names the structure and the price of one unit", () => {
    expect(structureText(MP)).toBe("Mar 2027 40/50 call spread");
    expect(entryPriceText(MP)).toBe("Paid $3.40 a unit.");
    expect(entryPriceText({ ...MP, kind: "bull put", lo: 200, hi: 230, unit: 16 })).toBe("Received $16 a unit.");
    expect(exitRuleText(MP)).toBe("The book's exit: a close under $33.74.");
  });

  it("states a result for one unit, a loss with a minus sign", () => {
    expect(closeText(EXIT)).toBe("Closed for $21.10, against $19.60 paid on 30 Nov 2026. +$1.50 a unit, 8% of the money at risk.");
    expect(rollOutText(CRDO)).toBe("Closed the earlier spread for $6.96, against $8.95 paid: −$1.99 a unit. That spread was opened before the record opened, so its result is not counted in the record's figure.");
  });

  it("uses no word the site's content gate bans", () => {
    const texts = [entryPriceText(MP), entryPriceText({ ...MP, byHand: true, paid: false }), exitRuleText({ ...MP, exit: { op: ">", level: 99 } }), closeText(EXIT), closeText({ ...EXIT, reason: "target" }), rollOutText(CRDO), CARRIED_IN_TEXT];
    for (const text of texts) for (const re of BANNED) expect(text.toLowerCase().match(re), text).toBeNull();
  });
});

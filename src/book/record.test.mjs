import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import { addTradingDays, isTradingDay, newYorkDay } from "./trading-days.mjs";
import {
  CARRIED_IN_TEXT,
  analysisHref,
  bookFile,
  carriedCloseText,
  closeParts,
  dueDate,
  entryPriceText,
  exitRuleText,
  parseBook,
  partsText,
  publicRows,
  projections,
  riskText,
  rollOpenText,
  rollOutParts,
  spreadMath,
  structureText,
  waitingText,
  waitingTrades,
} from "./record.mjs";

// Invented rows in the ledger's shape. This repository is public and a row is public only once it is due, so no
// ticker or figure here, or in any comment, is ever copied from the ledger.
const AAA = { date: "2026-12-02", t: "AAA", event: "entry", kind: "bull call", lo: 60, hi: 70, exp: "2027-09-17", unit: 4.5, target: 5.85, targetPct: 30, exit: { op: "<", level: 52.5 }, analysis: "2026-12-02", near: ["2026-12-18", 66.1], mid: ["2027-03-10", 71.2], far: ["2027-06-10", 74.3], public: "2026-12-16" };
const CCC = { date: "2026-12-02", t: "CCC", event: "roll", kind: "bull call", lo: 80, hi: 100, exp: "2027-09-17", unit: 6.2, target: 8.06, targetPct: 30, exit: { op: "<", level: 55 }, analysis: "2026-12-02", near: ["2026-12-18", 88], mid: ["2027-03-10", 97], far: ["2027-06-10", 104], public: "2026-12-16", out: 4.1, in: 5.6, result: -1.5, outCarriedIn: true };
const BBB = { date: "2026-12-02", t: "BBB", event: "exit", carriedIn: true, public: "2026-12-16" };
const EXIT = { date: "2026-12-17", t: "AAA", event: "exit", kind: "bull call", lo: 60, hi: 70, exp: "2027-09-17", out: 5.85, in: 4.5, entered: "2026-12-02", result: 1.35, pctOfRisk: 30, reason: "target" };
const book = (rows, waiting = [], asOf = "2026-12-03") => parseBook({ opened: "2026-12-02", asOf, waiting, rows });
const row = (date, t = "AAA") => ({ ...AAA, date, t, public: undefined });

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
    const b = book([row("2026-12-02", "AAA"), row("2026-12-03", "DDD")]);
    expect(publicRows(b, today).map((r) => r.t)).toEqual(["AAA"]);
    expect(waitingTrades(b, today)).toEqual({ count: 1, next: "2026-12-17", asOf: "2026-12-03" });
  });

  it("shows nothing the day before a row is due, even when the file already holds it", () => {
    const b = book([row("2026-12-02")]);
    expect(publicRows(b, "2026-12-15")).toEqual([]);
    expect(waitingTrades(b, "2026-12-15")).toEqual({ count: 1, next: "2026-12-16", asOf: "2026-12-03" });
  });

  it("does not trust the file's own public date: the fill date decides", () => {
    expect(() => book([{ ...AAA, public: "2026-12-10" }])).toThrow(/says public on 2026-12-10, the site's calendar says 2026-12-16/);
  });

  it("lists newest fill first, and within a day the later order first", () => {
    const b = book([BBB, { ...AAA, t: "AAX" }, EXIT, CCC]);
    expect(publicRows(b, "2027-01-30").map((r) => r.t)).toEqual(["AAA", "CCC", "AAX", "BBB"]);
  });

  it("counts waiting fills and names the first day one joins", () => {
    const b = book([], ["2026-12-03", "2026-12-02", "2026-12-02"]);
    expect(waitingTrades(b, "2026-12-04")).toEqual({ count: 3, next: "2026-12-16", asOf: "2026-12-03" });
    expect(waitingTrades(book([]), "2026-12-04")).toEqual({ count: 0, next: null, asOf: "2026-12-03" });
  });

  it("says on which day the waiting count was true, and never gives a due day in the past", () => {
    const w = waitingTrades(book([], ["2026-12-02", "2026-12-03"]), "2026-12-04");
    expect(waitingText(w, "2026-12-04")).toBe("On 3 December 2026, 2 trades were waiting. The first joins the record on 16 December 2026.");
    expect(waitingText(w, "2026-12-16", 3)).toBe("On 3 December 2026, 2 trades were waiting. The next is due and joins the record with the next update.");
    expect(waitingText({ count: 0, next: null, asOf: "2026-12-03" }, "2026-12-04")).toBe("No trades were waiting on 3 December 2026.");
  });
});

describe("the copy step from the ledger", () => {
  const ledger = { opened: "2026-12-02", rows: [BBB, AAA, { ...AAA, date: "2026-12-03", t: "DDD", public: "2026-12-17" }] };

  it("copies only rows due on the day and leaves the rest as fill dates", () => {
    expect(bookFile(ledger, "2026-12-15")).toEqual({ opened: "2026-12-02", asOf: "2026-12-15", waiting: ["2026-12-02", "2026-12-02", "2026-12-03"], rows: [] });
    const f = bookFile(ledger, "2026-12-16");
    expect(f.rows.map((r) => r.t)).toEqual(["BBB", "AAA"]);
    expect(f.waiting).toEqual(["2026-12-03"]);
  });

  it("refuses a ledger row with a key the contract does not name", () => {
    expect(() => bookFile({ opened: "2026-12-02", rows: [{ ...AAA, qty: 2 }] }, "2026-12-16")).toThrow(/Unrecognized key/);
  });
});

describe("the data contract", () => {
  it("accepts the ledger's rows as they are", () => {
    expect(() => book([BBB, AAA, CCC, EXIT])).not.toThrow();
  });

  it("refuses any key it does not name, so a size or an account figure cannot ride along", () => {
    for (const extra of [{ qty: 3 }, { orderId: "123" }, { account: "U1" }, { note: "free text" }]) {
      expect(() => book([{ ...AAA, ...extra }])).toThrow(/Unrecognized key/);
    }
    expect(() => parseBook({ opened: "2026-12-02", asOf: "2026-12-03", waiting: [], rows: [], netLiq: 1 })).toThrow(/Unrecognized key/);
  });

  it("refuses a row without the figure its kind of event always has, and a date before the record opened", () => {
    const { unit, ...noUnit } = AAA;
    expect(() => book([noUnit])).toThrow(/unit is required on an entry/);
    const { result, ...noResult } = EXIT;
    expect(() => book([noResult])).toThrow(/result is required on an exit/);
    const { out, ...noOut } = CCC;
    expect(() => book([noOut])).toThrow(/out is required on a roll/);
    expect(() => book([{ date: "2026-12-02", t: "AAA", event: "exit" }])).toThrow(/in is required on an exit not carried in/);
    expect(() => book([], ["2026-11-30"])).toThrow(/before the record opened/);
    expect(() => book([], ["2026-12-04"], "2026-12-03")).toThrow(/after the file was written/);
    expect(() => book([{ ...EXIT, entered: "2026-11-30" }])).toThrow(/before the record opened, but not marked carriedIn/);
  });

  it("holds no row in the committed file that is not yet due today, because this repository is public", () => {
    const committed = parseBook(JSON.parse(readFileSync(new URL("../data/book.json", import.meta.url), "utf8")));
    const today = newYorkDay(new Date());
    const early = committed.rows.filter((r) => dueDate(r.date) > today).map((r) => `${r.t} ${r.date}`);
    expect(early, "a row in src/data/book.json before its public day is already public in git").toEqual([]);
  });
});

describe("the money math", () => {
  it("prices each kind of vertical spread at expiry, for one unit", () => {
    expect(spreadMath(AAA)).toEqual({ maxGain: 5.5, maxLoss: 4.5, breakeven: 64.5 }); // bull call, debit
    expect(spreadMath({ ...AAA, kind: "bear put", lo: 150, hi: 160, unit: 3.2 })).toEqual({ maxGain: 6.8, maxLoss: 3.2, breakeven: 156.8 });
    expect(spreadMath({ ...AAA, kind: "bull put", lo: 300, hi: 320, unit: 7 })).toEqual({ maxGain: 7, maxLoss: 13, breakeven: 313 }); // credit
    expect(spreadMath({ ...AAA, kind: "bear call", lo: 400, hi: 410, unit: 2.75 })).toEqual({ maxGain: 2.75, maxLoss: 7.25, breakeven: 402.75 });
  });

  it("has no spread math for shares or a trade by hand, and refuses a price that cannot fit the width", () => {
    expect(spreadMath({ ...AAA, kind: "shares" })).toBeNull();
    expect(spreadMath({ ...AAA, byHand: true })).toBeNull();
    expect(() => spreadMath({ ...AAA, unit: 10 })).toThrow(/does not fit a 10-wide spread/);
  });
});

describe("the words", () => {
  it("names the structure, the price of one unit and its risk", () => {
    expect(structureText(AAA)).toBe("Sep 2027 60/70 call spread");
    expect(entryPriceText(AAA)).toBe("Paid $4.50 a unit.");
    expect(riskText(AAA)).toBe("Max gain $5.50, max loss $4.50, breakeven $64.50 at expiry.");
    expect(entryPriceText({ ...AAA, kind: "bull put", lo: 300, hi: 320, unit: 7 })).toBe("Received $7 a unit.");
    expect(exitRuleText(AAA)).toBe("The book's exit: a close under $52.50.");
  });

  it("states a result for one unit, a loss with a minus sign, and the rule that closed it", () => {
    expect(partsText(closeParts(EXIT))).toBe("Closed for $5.85, against $4.50 paid on 2 Dec 2026. +$1.35 a unit, 30% of the money at risk. The order set at entry filled.");
    expect(closeParts(EXIT).result).toBe("+$1.35 a unit");
    expect(partsText(rollOutParts(CCC))).toBe("Closed the earlier position for $4.10, against $5.60 at entry: \u2212$1.50 a unit. The earlier position was opened before the record opened on 2 December 2026.");
    expect(CARRIED_IN_TEXT).toBe("Opened before the record opened on 2 December 2026, so no result is shown for it.");
  });

  it("uses no word the site's content gate bans", () => {
    const texts = [entryPriceText(AAA), riskText(AAA), entryPriceText({ ...AAA, byHand: true, paid: false }), exitRuleText({ ...AAA, exit: { op: ">", level: 99 } }), partsText(closeParts(EXIT)), partsText(rollOutParts(CCC)), CARRIED_IN_TEXT, waitingText({ count: 2, next: "2026-12-16", asOf: "2026-12-03" }, "2026-12-04")];
    for (const text of texts) for (const re of BANNED) expect(text.toLowerCase().match(re), text).toBeNull();
  });
});

// Every shape the desk can write (stock-analyst-platform ai-team/growth/tools/book-desk.mjs `toRows` and `KEEP`).
const at = (event, rest) => ({ date: "2026-12-17", t: "AAA", event, public: "2027-01-04", ...rest });
const { event: _e, date: _d, public: _p, t: _t, ...READ } = AAA;
const SHAPES = {
  add: at("add", READ),
  addByHand: at("add", { unit: 4.2, paid: true, byHand: true }),
  secondAdd: at("add", { ...READ, n: 2 }),
  entryUnread: at("entry", { unit: 4.5, paid: true }),
  entryThin: at("entry", { kind: "bull call", unit: 4.5 }),
  rollByHand: at("roll", { unit: 2, paid: false, byHand: true, out: 3, in: 2.5, entered: "2026-12-02", result: 0.5 }),
  rollNoHistory: at("roll", { unit: 2, paid: true, byHand: true, out: 3, outCarriedIn: true }),
  rest: at("exit", { kind: "bull call", lo: 60, hi: 70, exp: "2027-09-17", out: 4, in: 4.5, entered: "2026-12-02", result: -0.5, rest: true, received: true }),
  carriedInFull: at("exit", { kind: "bull call", lo: 55, hi: 65, exp: "2027-01-15", out: 6, in: 4, entered: "2026-11-16", result: 2, pctOfRisk: 50, target: 6, reason: "target", carriedIn: true, received: true }),
  carriedBare: at("exit", { out: 2, received: false, carriedIn: true }),
  exitNoKind: at("exit", { out: 1, in: 2, entered: "2026-12-02", result: 1, pctOfRisk: 50, received: false, paid: false }),
  adjust: at("adjust", { ...READ, hi: 75, unit: 5.3, in: 4.5, entered: "2026-12-02" }),
  adjustUnread: at("adjust", { unit: 5.3, paid: false, in: 4.5, entered: "2026-11-16", carriedIn: true }),
  adjustToNothing: at("adjust", { unit: 0, paid: false, in: 4.5, entered: "2026-12-02" }),
  sharesByHand: at("entry", { kind: "shares", unit: 250, paid: true, byHand: true }),
  sharesAddByHand: at("add", { kind: "shares", unit: 251, paid: true, byHand: true }),
  sharesExit: at("exit", { kind: "shares", out: 260, in: 250, entered: "2026-12-02", result: 10, pctOfRisk: 4, received: true }),
  adjustBare: at("adjust", { unit: 5.3, paid: false, in: 4.5, entered: "2026-12-02" }),
  exitAdjusted: at("exit", { out: 4, in: 5.3, entered: "2026-12-02", result: 1.3, paid: false, adjusted: true, received: false }),
  exitAdjustedDebit: at("exit", { kind: "bull call", lo: 60, hi: 75, exp: "2027-09-17", out: 6, in: 5.3, entered: "2026-12-02", result: 0.7, pctOfRisk: 13, adjusted: true, received: true }),
  rollAdjusted: at("roll", { ...READ, out: 6, in: 5.3, entered: "2026-12-02", result: 0.7, adjusted: true }),
  sharesBare: at("exit", { kind: "shares", out: 260, carriedIn: true, received: true }),
  otherWayDebit: at("exit", { out: 1, in: 2, entered: "2026-12-02", result: -3, adjusted: true, received: false }),
  otherWayCredit: at("exit", { out: 1, in: 2, entered: "2026-12-02", result: 3, paid: false, adjusted: true, received: true }),
  shortShares: at("entry", { kind: "shares", unit: 250, paid: false, byHand: true }),
  shortSharesExit: at("exit", { kind: "shares", paid: false, out: 260, in: 250, entered: "2026-12-02", result: -10, received: false }),
  addCarried: at("add", { ...READ, carriedIn: true }),
};

describe("every row the desk can write", () => {
  it("parses, one at a time and together", () => {
    for (const [name, r] of Object.entries(SHAPES)) expect(() => book([r]), name).not.toThrow();
    expect(() => book(Object.values(SHAPES))).not.toThrow();
  });

  it("says an add as added, with no risk figures of its own", () => {
    expect(entryPriceText(SHAPES.add)).toBe("Added more of this spread at $4.50 a unit. A later result does not use this price.");
    expect(entryPriceText(SHAPES.addByHand)).toBe("Added at $4.20 a unit. Placed by hand; no analysis behind this one. A later result does not use this price.");
    expect(riskText(SHAPES.add)).toBe("");
  });

  it("says plainly when no analysis is behind a row, and never calls an unread one placed by hand", () => {
    expect(entryPriceText(SHAPES.entryUnread)).toBe("Paid $4.50 a unit. No analysis is shown for it.");
    expect(entryPriceText(SHAPES.rollByHand)).toBe("Received $2 a unit. Placed by hand; no analysis behind this one.");
    expect(rollOpenText(SHAPES.rollByHand)).toBe("Opened a new position.");
    expect(partsText(rollOutParts(SHAPES.rollNoHistory))).toBe("Closed the earlier position for $3. The earlier position was opened before the record opened, so no result is shown for it.");
    expect(projections(SHAPES.entryThin)).toEqual([]);
    expect(structureText(SHAPES.entryThin)).toBe("");
  });

  it("tells the rest of a close, a carried position told in full, and an exit with no kind", () => {
    expect(partsText(closeParts(SHAPES.rest))).toBe("Closed the rest for $4, against $4.50 paid on 2 Dec 2026. \u2212$0.50 a unit.");
    expect(closeParts(SHAPES.carriedInFull).tail).toBe(", 50% of the money at risk. The order set at entry filled. The position was opened before the record opened on 2 December 2026.");
    expect(closeParts(SHAPES.exitNoKind).lead).toBe("Closed for $1, against $2 received on 2 Dec 2026.");
    expect(closeParts(SHAPES.exitNoKind).tail).toBe("."); // sold, no structure: no percentage of the money at risk
    expect(closeParts(SHAPES.sharesExit).lead).toBe("Closed for $260, against $250 paid on 2 Dec 2026.");
  });

  it("says an adjustment as the position's cost now against before, with no result and no risk figures", () => {
    expect(entryPriceText(SHAPES.adjust)).toBe("Part of the position was changed. The book now holds this spread at a cost of $5.30 a unit; before, $4.50.");
    expect(entryPriceText(SHAPES.adjustUnread)).toBe("Part of the position was changed. It now stands for a credit of $5.30 a unit; before, $4.50. The position was opened before the record opened on 2 December 2026.");
    expect(riskText(SHAPES.adjust)).toBe("");
    expect(carriedCloseText(SHAPES.carriedBare)).toBe("Closed for $2. The position was opened before the record opened on 2 December 2026, so no result is shown for it.");
    expect(carriedCloseText(BBB)).toBe(CARRIED_IN_TEXT);
    expect(rollOpenText({ kind: "shares", paid: false })).toBe("Opened a new position.");
    expect(rollOpenText({ kind: "shares", paid: true })).toBe("Bought shares.");
  });

  it("says shares placed by hand as such, per share, and an add to a position from before the record as outside its figure", () => {
    expect(entryPriceText(SHAPES.sharesByHand)).toBe("Paid $250 a share. Placed by hand; no analysis behind this one.");
    expect(entryPriceText(SHAPES.sharesAddByHand)).toBe("Added more shares at $251 a share. Placed by hand; no analysis behind this one. A later result does not use this price.");
    expect(entryPriceText(SHAPES.addCarried)).toBe("Added more of this spread at $4.50 a unit. A later result does not use this price. The position was opened before the record opened on 2 December 2026.");
  });

  it("tells a close after an adjustment against the cost or credit then, never as an entry price", () => {
    expect(partsText(closeParts(SHAPES.exitAdjusted))).toBe("Closed for $4, against a credit of $5.30 after its adjustment. +$1.30 a unit.");
    expect(closeParts(SHAPES.exitAdjustedDebit).lead).toBe("Closed for $6, against a cost of $5.30 after its adjustment.");
    expect(rollOutParts(SHAPES.rollAdjusted).lead).toBe("Closed the earlier position for $6, against $5.30 after its adjustment:");
    expect(entryPriceText(SHAPES.adjustBare)).toBe("Part of the position was changed. It now stands for a credit of $5.30 a unit; before, $4.50.");
    expect(structureText(SHAPES.sharesBare)).toBe("Shares");
  });

  it("says a close that went the other way as money paid or received on top of what was there", () => {
    expect(partsText(closeParts(SHAPES.otherWayDebit))).toBe("Paid $1 to close it, on top of a cost of $2 after its adjustment. \u2212$3 a unit.");
    expect(closeParts(SHAPES.otherWayCredit).lead).toBe("Received $1 to close it, on top of a credit of $2 after its adjustment.");
  });

  it("says shares sold short as such, on the way in and on the way out", () => {
    expect(entryPriceText(SHAPES.shortShares)).toBe("Sold short at $250 a share. Placed by hand; no analysis behind this one.");
    expect(partsText(closeParts(SHAPES.shortSharesExit))).toBe("Closed for $260, against $250 received on 2 Dec 2026. \u2212$10 a unit.");
  });

  it("says an add to a short as a sale, by hand or analysed", () => {
    expect(entryPriceText(at("add", { kind: "shares", unit: 270, paid: false, byHand: true }))).toBe("Sold more shares short at $270 a share. Placed by hand; no analysis behind this one. A later result does not use this price.");
    expect(entryPriceText(at("add", { kind: "shares", unit: 270, paid: false }))).toBe("Sold more shares short at $270 a share. A later result does not use this price.");
  });

  it("says a roll whose closed side went the other way, told from the figures", () => {
    const paid = at("roll", { ...READ, out: 1, in: 9, entered: "2026-12-02", result: -10, adjusted: true });
    expect(partsText(rollOutParts(paid))).toBe("Paid $1 to close the earlier position, on top of $9 after its adjustment: \u2212$10 a unit.");
    const received = at("roll", { ...READ, out: 1, in: 9, entered: "2026-12-02", result: 10 });
    expect(rollOutParts(received).lead).toBe("Received $1 to close the earlier position, on top of $9 at entry:");
    expect(rollOutParts(SHAPES.rollAdjusted).lead).toMatch(/^Closed the earlier position/);
  });

  it("takes a share-class ticker and gives it no analysis link", () => {
    for (const t of ["XYZ B", "XYZ.B"]) {
      expect(() => book([{ ...SHAPES.sharesByHand, t }])).not.toThrow();
      expect(analysisHref(t)).toBeNull();
    }
    expect(analysisHref("AAA")).toContain("ticker=AAA");
  });

  it("does not count an add or an adjustment as a trade waiting", () => {
    const ledger = { opened: "2026-12-02", rows: [AAA, SHAPES.add, SHAPES.adjust] };
    expect(bookFile(ledger, "2026-12-15").waiting).toEqual(["2026-12-02"]);
    expect(waitingTrades(book([SHAPES.add]), "2026-12-18").count).toBe(0);
  });

  it("uses no word the site's content gate bans", () => {
    const texts = Object.values(SHAPES).flatMap((r) => (r.event === "exit" ? (r.in != null ? [partsText(closeParts(r))] : []) : [entryPriceText(r), ...(r.event === "roll" ? [partsText(rollOutParts(r)), rollOpenText(r)] : [])]));
    for (const text of texts) for (const re of BANNED) expect(text.toLowerCase().match(re), text).toBeNull();
  });
});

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
  isDue,
  newYorkMoment,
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

// ADR 1195 Amendment 1: from `sameDayFrom` a row is public on the day of its fill, from 16:00 New York.
describe("the switch to a same-day record", () => {
  const FROM = "2026-12-30";
  const at = (iso) => newYorkMoment(new Date(iso));
  const fill = (date, t) => ({ ...AAA, date, t, public: undefined });
  const ledger = (over = {}) => ({ opened: "2026-12-02", sameDayFrom: FROM, rows: [fill("2026-12-18", "AAA"), fill("2026-12-29", "BBB"), fill("2026-12-30", "CCC")], ...over });
  const point = (date, per100) => ({ date, per100, spx: 2, trades: 6, up: 1, down: 2, open: 3, before: 4 });
  const SCORE = [point("2026-12-18", -7), point("2026-12-29", -6), point("2026-12-30", -4)];
  const tickers = (rows) => rows.map((r) => r.t);

  it("holds the same rows with no switch and before the switch day, and no word of the switch", () => {
    // The ledger as it stands the day before: it holds nothing filled later.
    const eve = ledger({ rows: ledger().rows.filter((r) => r.date <= "2026-12-29") });
    const { sameDayFrom, ...unset } = eve;
    const day = at("2026-12-29T22:00:00Z");
    const plain = bookFile(unset, day);
    expect(plain.rows).toEqual([]);
    expect(Object.keys(plain)).toEqual(["opened", "asOf", "waiting", "rows"]);
    expect(bookFile(eve, day)).toEqual(plain);
    // The score comes with both (stock-analyst-platform#4776), and changes nothing else in the file.
    const { score, ...rest } = bookFile(unset, day, SCORE);
    expect(rest).toEqual(plain);
    expect(bookFile(eve, day, SCORE)).toEqual({ ...rest, score });
  });

  it("writes the score to the last close before the switch, and nothing of a trade still waiting but its day", () => {
    const eve = ledger({ sameDayFrom: undefined, rows: [fill("2026-12-28", "ZZWAIT")] });
    const morning = bookFile(eve, at("2026-12-29T15:20:00Z"), SCORE);
    expect(morning.score.map((p) => p.date)).toEqual(["2026-12-18"]); // that day's own point only after its close
    expect(bookFile(eve, at("2026-12-29T21:00:00Z"), SCORE).score.map((p) => p.date)).toEqual(["2026-12-18", "2026-12-29"]);
    expect(morning.rows).toEqual([]);
    expect(morning.waiting).toEqual(["2026-12-28"]);
    expect(JSON.stringify(morning)).not.toContain("ZZWAIT");
    // A score that names a trade is refused, not copied.
    expect(() => bookFile(eve, at("2026-12-29T15:20:00Z"), [{ ...SCORE[0], t: "ZZWAIT" }])).toThrow(/Unrecognized key/);
  });

  it("on the switch day copies every waiting row at once, and that day's own only from 16:00", () => {
    const midday = bookFile(ledger(), at("2026-12-30T17:00:00Z"), SCORE);
    expect(tickers(midday.rows)).toEqual(["AAA", "BBB"]);
    expect(midday.waiting).toEqual([]); // today's is not "waiting": nothing of it leaves the ledger yet
    expect(midday.sameDayFrom).toBe(FROM);
    expect(midday.score.map((p) => p.date)).toEqual(["2026-12-18", "2026-12-29"]);
    expect(bookFile(ledger(), at("2026-12-30T20:59:00Z")).rows).toHaveLength(2);
    const closed = bookFile(ledger(), at("2026-12-30T21:00:00Z"), SCORE);
    expect(tickers(closed.rows)).toEqual(["AAA", "BBB", "CCC"]);
    expect(closed.score).toHaveLength(3);
  });

  it("holds the page to the hour too: a rebuild at midday shows nothing filled that day", () => {
    const file = bookFile(ledger(), at("2026-12-30T21:00:00Z"));
    expect(tickers(publicRows(file, at("2026-12-30T17:00:00Z")))).toEqual(["BBB", "AAA"]);
    expect(tickers(publicRows(file, at("2026-12-30T21:00:00Z")))).toEqual(["CCC", "BBB", "AAA"]);
    expect(waitingTrades(file, at("2026-12-30T17:00:00Z")).count).toBe(0);
  });

  it("never shows a row before its fill, and reads a half day, a holiday, a weekend and the small hours by the same clock", () => {
    const sw = { sameDayFrom: "2026-12-23" };
    expect(isDue("2026-12-31", at("2026-12-30T23:59:00Z"), sw)).toBe(false);
    expect(isDue("2026-12-24", at("2026-12-24T18:30:00Z"), sw)).toBe(false); // half day, closed at 13:00, still waits
    expect(isDue("2026-12-24", at("2026-12-24T21:00:00Z"), sw)).toBe(true);
    expect(isDue("2026-12-31", at("2027-01-01T15:00:00Z"), sw)).toBe(true); // holiday
    expect(isDue("2027-01-08", at("2027-01-09T05:30:00Z"), sw)).toBe(true); // 00:30 on a Saturday
    expect(isDue("2027-01-11", at("2027-01-11T06:00:00Z"), sw)).toBe(false); // 01:00, an overnight fill
    expect(newYorkMoment(new Date("2027-07-01T20:00:00Z")).afterClose).toBe(true); // 16:00 in daylight time
  });

  it("goes back to ten days without taking down a row already shown", () => {
    const undone = ledger({ sameDayUntil: "2026-12-30" });
    const file = bookFile(undone, at("2026-12-30T21:00:00Z"));
    expect(tickers(file.rows)).toEqual(["AAA", "BBB"]);
    expect(file.waiting).toEqual(["2026-12-30"]);
    expect(dueDate("2026-12-30", file)).toBe("2027-01-14");
  });

  it("refuses a ledger that lost the switch after the record took it, a switch that is not a day, and one dated ahead of the file", () => {
    const published = bookFile(ledger(), at("2026-12-30T21:00:00Z"));
    const { sameDayFrom, ...stale } = ledger();
    expect(() => bookFile(stale, at("2026-12-31T21:00:00Z"), [], published)).toThrow(/a stale ledger would take down rows/);
    for (const bad of ["30 Dec", "2026-12-3", "", true]) expect(() => bookFile(ledger({ sameDayFrom: bad }), at("2026-12-30T21:00:00Z")), String(bad)).toThrow(/switch does not read/);
    expect(() => parseBook({ ...published, sameDayFrom: "2027-01-04" })).toThrow(/is after the file was written/);
  });

  describe("the switch day itself, which releases what waits and cannot be taken back", () => {
    // The record as published before any switch.
    const before = () => ({ opened: "2026-12-02", asOf: "2026-12-29", waiting: ["2026-12-18"], rows: [] });
    const first = (sameDayFrom, now, over = {}) => bookFile(ledger({ sameDayFrom, ...over }), at(now), [], before());

    it("refuses a day already past on the first publish, and says what to write", () => {
      expect(() => first("2026-12-03", "2026-12-30T21:00:00Z")).toThrow(/sameDayFrom 2026-12-03, before today \(2026-12-30 in New York\).*Nothing was written\. To switch today, set "sameDayFrom": "2026-12-30"/);
      expect(() => first("2025-12-30", "2026-12-30T21:00:00Z")).toThrow(/before today/); // a mistyped year
      expect(() => bookFile(ledger({ sameDayFrom: "2026-12-03" }), at("2026-12-30T21:00:00Z"))).toThrow(/before today/); // no published file given
    });

    it("takes today's date until midnight in New York, and a later one, which releases nothing yet", () => {
      for (const now of ["2026-12-30T15:20:00Z", "2026-12-31T04:30:00Z"]) expect(first(FROM, now).sameDayFrom).toBe(FROM); // 10:20 and 23:30
      expect(() => first(FROM, "2026-12-31T05:30:00Z")).toThrow(/before today \(2026-12-31/); // 00:30: a day late
      const { sameDayFrom: _, ...unset } = ledger();
      expect(first("2027-01-04", "2026-12-30T21:00:00Z")).toEqual(bookFile(unset, at("2026-12-30T21:00:00Z"), [], before()));
    });

    it("takes the published date on every later day", () => {
      const published = first(FROM, "2026-12-30T21:00:00Z");
      expect(bookFile(ledger(), at("2027-02-01T21:00:00Z"), [], published).sameDayFrom).toBe(FROM);
    });

    it("refuses a changed date after the switch, earlier or later, and says which to put back", () => {
      const published = first(FROM, "2026-12-30T21:00:00Z");
      for (const moved of ["2026-12-03", "2026-12-31", "2027-02-01"]) {
        expect(() => bookFile(ledger({ sameDayFrom: moved }), at("2026-12-31T21:00:00Z"), [], published), moved).toThrow(/switched on 2026-12-30 .* Put "sameDayFrom": "2026-12-30" back\./);
      }
    });

    it("refuses to drop or push back a return to ten days while it holds a row, which would release it", () => {
      // Back to ten days from the 31st: that day's fill is held.
      const back = ledger({ sameDayUntil: "2026-12-31", rows: [fill("2026-12-18", "AAA"), fill("2026-12-31", "DDD")] });
      const published = bookFile(back, at("2026-12-31T21:00:00Z"), [], first(FROM, "2026-12-30T21:00:00Z"));
      expect(tickers(published.rows)).toEqual(["AAA"]);
      const { sameDayUntil: _, ...dropped } = back;
      for (const moved of [dropped, { ...back, sameDayUntil: "2027-01-04" }]) {
        expect(() => bookFile(moved, at("2027-01-04T21:00:00Z"), [], published)).toThrow(/went back to ten days on 2026-12-31 .* would release .* Put "sameDayUntil": "2026-12-31" back\./);
      }
      expect(tickers(bookFile(back, at("2027-01-04T21:00:00Z"), [], published).rows)).toEqual(["AAA"]);
      // Once nothing is held, same-day may come back.
      expect(bookFile(dropped, at("2027-02-01T21:00:00Z"), [], published).rows).toHaveLength(2);
    });

    it("publishes once the message has been followed, where the desk had already marked a row for the old date", () => {
      // A run missed on the switch day: the desk marked that day's fill public that day, and the date is now past.
      const marked = [{ ...fill("2026-12-30", "CCC"), public: "2026-12-30" }];
      expect(() => first(FROM, "2026-12-31T21:00:00Z", { rows: marked })).toThrow(/delete "public" from the ledger rows filled on 2026-12-30/);
      const corrected = marked.map(({ public: _, ...r }) => r);
      expect(tickers(first("2026-12-31", "2026-12-31T21:00:00Z", { rows: corrected }).rows)).toEqual(["CCC"]);
    });
  });

  it("refuses a score that lost a published day, and takes one that grew or restated a figure", () => {
    const published = bookFile(ledger(), at("2026-12-30T21:00:00Z"), SCORE);
    const next = (score) => bookFile(ledger(), at("2026-12-31T21:00:00Z"), score, published);
    expect(() => next([])).toThrow(/2026-12-18, 2026-12-29, 2026-12-30 and this one does not/); // no score.json
    expect(() => next(SCORE.slice(0, 2))).toThrow(/the published score has 2026-12-30 and/); // an older one
    expect(() => next([SCORE[0], SCORE[2], point("2026-12-31", -3)])).toThrow(/the published score has 2026-12-29 and/); // as long, with a hole
    expect(next([...SCORE.slice(0, 2), point("2026-12-30", -5), point("2026-12-31", -3)]).score).toHaveLength(4);
  });

  it("takes the desk's public day for a same-day row, and no third day", () => {
    const sameDayRow = { ...AAA, date: "2026-12-30", public: "2026-12-30" };
    expect(() => bookFile(ledger({ rows: [sameDayRow] }), at("2026-12-30T21:00:00Z"))).not.toThrow();
    expect(() => bookFile(ledger({ rows: [{ ...sameDayRow, public: "2027-01-04" }] }), at("2026-12-30T21:00:00Z"))).toThrow(/the site's calendar says 2027-01-14/);
  });

  it("holds a score point to two figures and counts of trades, one a day, inside the record", () => {
    const published = bookFile(ledger(), at("2026-12-30T21:00:00Z"), SCORE);
    for (const extra of [{ value: 1200 }, { size: 3 }, { mark: 4.2 }]) {
      expect(() => bookFile(ledger(), at("2026-12-30T21:00:00Z"), [{ ...SCORE[0], ...extra }])).toThrow(/Unrecognized key/);
    }
    expect(() => parseBook({ ...published, score: [SCORE[1], SCORE[0]] })).toThrow(/oldest first/);
    expect(() => parseBook({ ...published, score: [SCORE[0], SCORE[0]] })).toThrow(/one a day/);
    expect(() => parseBook({ ...published, score: [point("2026-12-31", 1)] })).toThrow(/outside the record/);
    expect(() => parseBook({ ...published, score: [{ ...SCORE[0], up: 4 }] })).toThrow(/more won, lost and open trades than trades/);
    expect(() => parseBook({ ...published, score: [{ ...SCORE[0], open: 1.5 }] })).toThrow();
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

  it("holds no row in the committed file that is not yet due now, because this repository is public", () => {
    const committed = parseBook(JSON.parse(readFileSync(new URL("../data/book.json", import.meta.url), "utf8")));
    const now = newYorkMoment(new Date());
    const early = committed.rows.filter((r) => !isDue(r.date, now, committed)).map((r) => `${r.t} ${r.date}`);
    expect(early, "a row in src/data/book.json before it is public is already public in git").toEqual([]);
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

  it("never says who placed a row", () => {
    for (const [name, r] of Object.entries(SHAPES)) expect(entryPriceText(r), name).not.toMatch(/by hand|placed/i);
  });

  it("copies each row without the mark of who placed it, which the page does not read", () => {
    const { byHand: _, ...bare } = SHAPES.sharesByHand;
    expect(bookFile({ opened: "2026-12-02", rows: [SHAPES.sharesByHand] }, "2027-01-11").rows).toEqual([bare]);
  });

  it("says an add as added, with no risk figures of its own", () => {
    expect(entryPriceText(SHAPES.add)).toBe("Added more of this spread at $4.50 a unit. A later result does not use this price.");
    expect(entryPriceText(SHAPES.addByHand)).toBe("Added at $4.20 a unit. No analysis is shown for it. A later result does not use this price.");
    expect(riskText(SHAPES.add)).toBe("");
  });

  it("says plainly when no analysis is shown for a row with no structure", () => {
    expect(entryPriceText(SHAPES.entryUnread)).toBe("Paid $4.50 a unit. No analysis is shown for it.");
    expect(entryPriceText(SHAPES.rollByHand)).toBe("Received $2 a unit. No analysis is shown for it.");
    expect(rollOpenText(SHAPES.rollByHand)).toBe("Opened a new position.");
    expect(partsText(rollOutParts(SHAPES.rollNoHistory))).toBe("Closed the earlier position for $3. The earlier position was opened before the record opened, so no result is shown for it.");
    expect(projections(SHAPES.entryThin)).toEqual([]);
    const row = { near: ["2027-01-04", 61], mid: ["2027-04-01", 68], far: ["2027-07-01", 74] };
    expect(projections(row)).toEqual([["2 weeks", row.near], ["3 months", row.mid]]); // never the 6-month price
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

  it("says shares per share, and an add to a position from before the record as outside its figure", () => {
    expect(entryPriceText(SHAPES.sharesByHand)).toBe("Paid $250 a share.");
    expect(entryPriceText(SHAPES.sharesAddByHand)).toBe("Added more shares at $251 a share. A later result does not use this price.");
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
    expect(entryPriceText(SHAPES.shortShares)).toBe("Sold short at $250 a share.");
    expect(partsText(closeParts(SHAPES.shortSharesExit))).toBe("Closed for $260, against $250 received on 2 Dec 2026. \u2212$10 a unit.");
  });

  it("says an add to a short as a sale, with a structure read or not", () => {
    expect(entryPriceText(at("add", { kind: "shares", unit: 270, paid: false, byHand: true }))).toBe("Sold more shares short at $270 a share. A later result does not use this price.");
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
    expect(analysisHref("AAA")).toBe("/go/try?ticker=AAA&utm_source=site&utm_medium=book&utm_campaign=record&at=record");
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

// An iron condor, in the shape the desk writes it (book-desk.mjs, stock-analyst-platform#4707): four strikes, no lo
// or hi, one expiry, and `unit` the net credit for one condor, with no `paid`. Invented figures, like every row here.
const CONDOR = { date: "2026-12-17", t: "EEE", event: "entry", kind: "iron condor", strikes: [210, 215, 230, 235], exp: "2027-03-19", unit: 2.37, target: 1.66, exit: { op: ">", level: 228.4 }, analysis: "2026-12-17", near: ["2027-01-04", 222], mid: ["2027-03-22", 219], far: ["2027-06-22", 224], public: "2027-01-04" };
const CONDOR_EXIT = { date: "2027-01-08", t: "EEE", event: "exit", kind: "iron condor", strikes: [210, 215, 230, 235], exp: "2027-03-19", out: 1.66, in: 2.37, entered: "2026-12-17", result: 0.71, pctOfRisk: 27, reason: "target", received: false };
// One wing closed: the desk writes the adjustment with no structure.
const CONDOR_ADJUST = { date: "2027-01-06", t: "EEE", event: "adjust", kind: null, unit: 1.9, paid: false, in: 2.37, entered: "2026-12-17" };

describe("an iron condor", () => {
  it("parses as the desk writes it: entry, adjustment with no structure, exit, and a roll into one", () => {
    expect(() => book([CONDOR, CONDOR_ADJUST, CONDOR_EXIT])).not.toThrow();
    expect(() => book([{ ...CONDOR, event: "roll", out: 3, in: 2.5, entered: "2026-12-02", result: -0.5 }])).not.toThrow();
    expect(() => book([{ ...CONDOR, strikes: [210, 220, 220, 230] }])).not.toThrow(); // short strikes may meet
    expect(bookFile({ opened: "2026-12-02", rows: [CONDOR] }, "2027-01-04").rows).toEqual([CONDOR]);
  });

  it("refuses strikes out of order, the wrong count, strikes on any other row, lo and hi on a condor, and a condor with no strikes", () => {
    for (const strikes of [[215, 210, 230, 235], [210, 215, 235, 230], [210, 231, 230, 235], [210, 210, 230, 235]]) {
      expect(() => book([{ ...CONDOR, strikes }]), String(strikes)).toThrow(/long put < short put <= short call < long call/);
    }
    for (const strikes of [[210, 215, 230], [210, 215, 230, 235, 240], [0, 215, 230, 235]]) expect(() => book([{ ...CONDOR, strikes }]), String(strikes)).toThrow();
    expect(() => book([{ ...AAA, strikes: [55, 60, 70, 75] }])).toThrow(/strikes belong only to an iron condor/);
    expect(() => book([{ ...CONDOR_ADJUST, strikes: [210, 215, 230, 235] }])).toThrow(/strikes belong only to an iron condor/);
    expect(() => book([{ ...CONDOR, lo: 215, hi: 230 }])).toThrow(/strikes, not lo and hi/);
    const { strikes, ...bare } = CONDOR;
    for (const event of ["entry", "exit"]) expect(() => book([{ ...(event === "exit" ? CONDOR_EXIT : bare), strikes: undefined, event }]), event).toThrow(/strikes are required on an iron condor/);
    expect(() => book([{ ...bare, event: "roll", out: 3 }])).toThrow(/strikes are required on an iron condor roll/);
  });

  it("prices one unit as the desk does: the credit is the max gain, the wider wing less the credit the max loss, two breakevens", () => {
    expect(spreadMath(CONDOR)).toEqual({ maxGain: 2.37, maxLoss: 2.63, breakevens: [212.63, 232.37] });
    // Unequal wings: the wider one sets the loss.
    expect(spreadMath({ ...CONDOR, strikes: [40, 45, 60, 70], unit: 3 })).toEqual({ maxGain: 3, maxLoss: 7, breakevens: [42, 63] });
    expect(spreadMath({ ...CONDOR, strikes: [40, 50, 60, 65], unit: 3 })).toEqual({ maxGain: 3, maxLoss: 7, breakevens: [47, 63] });
    expect(() => spreadMath({ ...CONDOR, unit: 5 })).toThrow(/does not fit an iron condor whose wider wing is 5/);
    expect(() => spreadMath({ ...CONDOR, unit: 0 })).toThrow(/does not fit/);
    expect(spreadMath(CONDOR_ADJUST)).toBeNull();
    expect(spreadMath({ ...CONDOR, event: "add" })).toBeNull();
  });

  it("is a credit, said as received, with its structure and both breakevens", () => {
    expect(structureText(CONDOR)).toBe("Mar 2027 210/215/230/235 iron condor");
    expect(structureText({ ...CONDOR, strikes: [42.5, 45, 60, 62.5] })).toBe("Mar 2027 42.5/45/60/62.5 iron condor");
    expect(structureText(CONDOR_ADJUST)).toBe("");
    expect(entryPriceText(CONDOR)).toBe("Received $2.37 a unit.");
    expect(riskText(CONDOR)).toBe("Max gain $2.37, max loss $2.63, breakevens $212.63 and $232.37 at expiry.");
    expect(exitRuleText(CONDOR)).toBe("The book's exit: a close above $228.40.");
    expect(rollOpenText({ ...CONDOR, event: "roll" })).toBe("Opened this iron condor.");
    expect(entryPriceText({ ...CONDOR, event: "add" })).toBe("Added more of this iron condor at $2.37 a unit. A later result does not use this price.");
  });

  it("tells a wing closed as the position's credit now against before, and the close against the credit received", () => {
    expect(entryPriceText(CONDOR_ADJUST)).toBe("Part of the position was changed. It now stands for a credit of $1.90 a unit; before, $2.37.");
    expect(riskText(CONDOR_ADJUST)).toBe("");
    expect(partsText(closeParts(CONDOR_EXIT))).toBe("Closed for $1.66, against $2.37 received on 17 Dec 2026. +$0.71 a unit, 27% of the money at risk. The order set at entry filled.");
  });

  it("uses no word the site's content gate bans", () => {
    const texts = [structureText(CONDOR), entryPriceText(CONDOR), riskText(CONDOR), rollOpenText(CONDOR), partsText(closeParts(CONDOR_EXIT)), entryPriceText(CONDOR_ADJUST)];
    for (const text of texts) for (const re of BANNED) expect(text.toLowerCase().match(re), text).toBeNull();
  });
});

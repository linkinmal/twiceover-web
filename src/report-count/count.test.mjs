import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { toolBundleFailures } from "../../ci/content-rules.mjs";
import { payoffAt, positionStats } from "../playables/option-payoff-calculator/payoff-builder.mjs";
import { KINDS, UNDER_LINE, countPastMoves } from "./count.mjs";

/** JPM's real last four moves at a made-up $300 price (stock-analyst-platform#4764). */
const MOVES = [
  ["2026-10-13", -0.9],
  ["2026-07-14", 2.5],
  ["2026-04-14", -0.8],
  ["2026-01-13", -4.2],
];
const reportsOf = (moves) => moves.map(([date, move]) => ({ date, move }));
const jan14 = (timing) => ({ announced: true, date: "2027-01-14", timing });
const JPM = { symbol: "JPM", company: "JPMorgan Chase & Co.", short: "JPMorgan", next: jan14("before the open"), reports: reportsOf(MOVES), missing: 0 };
const DELTA = {
  symbol: "DAL",
  company: "Delta Air Lines",
  short: "Delta",
  next: { announced: false, checkedOn: "2026-12-22" },
  reports: reportsOf([["2026-10-09", 0], ["2026-07-10", -1.8], ["2026-04-08", 3.7], ["2026-01-13", -2.4]]),
  missing: 0,
};

const typed = (kind, strikes, net) => ({ kind, strikes, net });
const longCall = (k, n) => typed("long-call", [k], n);
const straddle = (k, n) => typed("straddle", [k], n);
const condor = (put, call, n) => typed("condor", [put, call], n);

const ask = (more = {}) => countPastMoves({ stock: JPM, price: 300, trade: longCall(305, 2), expiration: "2027-01-15", today: "2026-12-24", ...more });
const withMoves = (moves, more = {}) => ({ ...JPM, reports: reportsOf(moves.map((m, i) => [MOVES[i][0], m])), ...more });
const delta = (more = {}) => ask({ stock: DELTA, price: 50, trade: longCall(51, 0.5), ...more });

/**
 * The PM's seven worked trades and the eighth kind, each with its full set of legs as the payoff calculator
 * takes them: [call or put, +1 bought or -1 sold, strike, premium], the one net price carried on one leg.
 */
const TRADES = [
  ["iron condor 285/290/310/315 for a 1.50 credit", condor(290, 310, 1.5), [["p", 1, 285, 0], ["p", -1, 290, 1.5], ["c", -1, 310, 0], ["c", 1, 315, 0]], [288.5, 311.5], 0, 1, "loses"],
  ["long 305 call paid 2.00", longCall(305, 2), [["c", 1, 305, 2]], [307], 1, 0, "makes money"],
  ["call debit spread 300/310 paid 4.00", typed("call-debit", [300], 4), [["c", 1, 300, 4], ["c", -1, 310, 0]], [304], 1, 0, "makes money"],
  ["put debit spread 300/290 paid 4.00", typed("put-debit", [300], 4), [["p", 1, 300, 4], ["p", -1, 290, 0]], [296], 0, 1, "makes money"],
  ["put credit spread 290/285 for a 1.00 credit", typed("put-credit", [290], 1), [["p", -1, 290, 1], ["p", 1, 285, 0]], [289], 0, 1, "loses"],
  ["long 300 straddle paid 9.00", straddle(300, 9), [["c", 1, 300, 9], ["p", 1, 300, 0]], [291, 309], 0, 1, "makes money"],
  ["long 290 call paid 3.00, already past", longCall(290, 3), [["c", 1, 290, 3]], [293], 0, 1, "loses"],
  ["long 295 put paid 2.00", typed("long-put", [295], 2), [["p", 1, 295, 2]], [293], 0, 1, "makes money"],
  ["call credit spread 305/310 for a 1.00 credit", typed("call-credit", [305], 1), [["c", -1, 305, 1], ["c", 1, 310, 0]], [306], 1, 0, "loses"],
];

describe("the worked trades, at $300 on JPM's last four reports", () => {
  it.each(TRADES)("%s", (_name, trade, _legs, bes, up, down, outcome) => {
    const r = ask({ trade });
    expect.soft(r.state).toBe("count");
    expect.soft(r.bes).toEqual(bes);
    expect.soft(r.outcome).toBe(outcome);
    expect.soft([r.count, r.measured, r.total, r.up, r.down]).toEqual([up + down, 4, 4, up, down]);
    expect.soft(r.notes).toEqual([]);
  });

  it("covers all eight kinds", () => {
    expect(new Set(TRADES.map(([, t]) => t.kind))).toEqual(new Set(Object.keys(KINDS)));
  });

  it.each(TRADES)("%s: the breakevens and the side that loses agree with the payoff calculator", (_name, trade, legs) => {
    const position = { stockUnits: 0, legs };
    const r = ask({ trade });
    expect(positionStats(position, 300).breakEvens.map((b) => Math.round(b * 100) / 100)).toEqual(r.bes);
    for (const at of r.bes) {
      // A cent past each breakeven, on the side away from today's price.
      const past = at > 300 ? at + 0.01 : at - 0.01;
      expect.soft(payoffAt(position, 300, past) > 0 ? "makes money" : "loses", `${at}`).toBe(r.outcome);
    }
  });

  it("lays each past move on today's price", () => {
    expect(ask().reports).toEqual([
      { date: "2026-10-13", move: -0.9, lands: 297.3, past: null },
      { date: "2026-07-14", move: 2.5, lands: 307.5, past: "up" },
      { date: "2026-04-14", move: -0.8, lands: 297.6, past: null },
      { date: "2026-01-13", move: -4.2, lands: 287.4, past: null },
    ]);
  });

  it("says which side of today's price each breakeven is", () => {
    expect.soft(ask()).toMatchObject({ lo: null, hi: 307 });
    expect.soft(ask({ trade: longCall(290, 3) })).toMatchObject({ lo: 293, hi: null });
    expect.soft(ask({ trade: straddle(300, 9) })).toMatchObject({ lo: 291, hi: 309 });
  });
});

describe("the sentences, word for word", () => {
  it.each([
    ["one breakeven above today's price", longCall(305, 2), "After 1 of its last 4 reports, JPM rose further than your breakeven is from today's price. Above it, this trade makes money at expiration."],
    ["one breakeven below it", typed("put-credit", [290], 1), "After 1 of its last 4 reports, JPM fell further than your breakeven is from today's price. Below it, this trade loses at expiration."],
    ["a call bought long ago", longCall(290, 3), "After 1 of its last 4 reports, JPM fell further than your breakeven is from today's price. Below it, this trade loses at expiration."],
    ["two breakevens that lose", condor(290, 310, 1.5), "After 1 of its last 4 reports, JPM moved further than one of your breakevens is from today's price: 0 up, 1 down. Past either one, this trade loses at expiration."],
    ["two that make money", straddle(300, 9), "After 1 of its last 4 reports, JPM moved further than one of your breakevens is from today's price: 0 up, 1 down. Past either one, this trade makes money at expiration."],
    ["none past two", condor(250, 350, 1.5), "After none of its last 4 reports did JPM move further than either of your breakevens is from today's price. Past either one, this trade loses at expiration."],
    ["none past one above", longCall(340, 2), "After none of its last 4 reports did JPM rise further than your breakeven is from today's price. Above it, this trade makes money at expiration."],
    ["none past one below", typed("put-credit", [250], 1), "After none of its last 4 reports did JPM fall further than your breakeven is from today's price. Below it, this trade loses at expiration."],
  ])("%s", (_name, trade, sentence) => {
    const r = ask({ trade });
    expect.soft(r.sentence).toBe(sentence);
    expect.soft(`${r.lead} ${r.then}`.replace(/[«»]/g, "")).toBe(sentence);
    expect.soft(r.lead).toContain(`«${r.count || "none"}»`);
  });

  it("the line under it", () => {
    expect(UNDER_LINE).toBe(
      "Each past move is laid on today's price. Options were priced differently before those reports, so this does not say how this trade would have done then. Breakevens apply at expiration.",
    );
  });

  it("a stock just picked, before any trade: its moves, and what to type", () => {
    const r = countPastMoves({ stock: DELTA, today: "2026-12-24" });
    expect.soft(r.state).toBe("no-trade");
    expect.soft(r.lead).toBe("How DAL moved after its last 4 reports.");
    expect.soft(r.then).toBe("Type DAL's price and your trade to see your breakevens over them.");
    expect.soft(r.reports.map((x) => [x.move, x.past])).toEqual([[0, null], [-1.8, null], [3.7, null], [-2.4, null]]);
    expect.soft(r.notes).toEqual(["On 22 December, Delta had not announced its next report date. Check that your options expire after that report."]);
    expect.soft([r.bes, r.count]).toEqual([null, null]);
  });
});

describe("whether the trade meets the next report", () => {
  it("expiring before the report's move is in: no count, and why", () => {
    const r = ask({ expiration: "2027-01-08" });
    expect.soft(r).toMatchObject({ state: "too-early", count: null, up: null, down: null, outcome: null });
    expect.soft(r.bes).toEqual([307]);
    expect.soft(r.reports.map((x) => x.past)).toEqual([null, null, null, null]);
    expect.soft(r.sentence).toBe("Your options expire on 8 January, before the move after JPM's 14 January report. There is nothing to count.");
  });

  it.each([
    ["before the open", "2027-01-13", "too-early"],
    ["before the open", "2027-01-14", "count"],
    ["before the open", "2027-01-15", "count"],
    ["after the close", "2027-01-14", "too-early"],
    ["after the close", "2027-01-15", "count"],
    // A date with no time: the later of the two sessions (PM, 24 December).
    [null, "2027-01-14", "too-early"],
    [null, "2027-01-15", "count"],
  ])("a report %s on 14 January, options expiring %s: %s", (timing, expiration, state) => {
    expect(ask({ stock: { ...JPM, next: jan14(timing) }, expiration }).state).toBe(state);
  });

  it("a date the company had not announced: the count, and the day that was checked, with no report date", () => {
    const r = delta();
    expect.soft(r.state).toBe("count");
    expect.soft(r.notes).toEqual(["On 22 December, Delta had not announced its next report date. Check that your options expire after that report."]);
  });

  it("makes no claim about the announcement once the check is more than 14 days old", () => {
    const stock = { ...DELTA, next: { announced: false, checkedOn: "2026-12-10" } };
    expect.soft(delta({ stock, today: "2026-12-24" }).notes).toEqual(["On 10 December, Delta had not announced its next report date. Check that your options expire after that report."]);
    expect.soft(delta({ stock, today: "2026-12-25" }).notes).toEqual(["Check that your options expire after its next report."]);
  });

  it.each([
    ["nobody has checked", { announced: false }],
    ["there is nothing about it", undefined],
  ])("makes none where %s", (_name, next) => {
    expect(delta({ stock: { ...DELTA, next } }).notes).toEqual(["Check that your options expire after its next report."]);
  });

  it("from a week before the day it came last year, says the report may be missing", () => {
    const at = (today) => delta({ stock: { ...DELTA, next: { announced: false, checkedOn: "2027-01-02" } }, today, expiration: "2027-02-19" }).notes;
    expect.soft(at("2027-01-05")).toEqual(["On 2 January, Delta had not announced its next report date. Check that your options expire after that report."]);
    expect.soft(at("2027-01-06")).toEqual(["Delta may have reported again since 9 October. Check that your options expire after its next report."]);
  });

  // The PM's ruling of 26 December: the count stays, and says what to check while the report is not in it.
  const NOT_IN = "The 14 January report is not in this count yet.";
  const IF_OUT = "If it is already out, check that your options expire after the next one.";
  const OUT = "Check that your options expire after the next one.";
  it.each([
    ["before the open", "2027-01-13", []],
    ["before the open", "2027-01-14", [NOT_IN, IF_OUT]],
    ["after the close", "2027-01-14", [NOT_IN, IF_OUT]],
    [null, "2027-01-14", [NOT_IN, IF_OUT]],
    ["before the open", "2027-01-15", [NOT_IN, OUT]],
    ["after the close", "2027-01-15", [NOT_IN, OUT]],
    ["before the open", "2027-02-01", [NOT_IN, OUT]],
  ])("a report %s, asked on %s", (timing, today, notes) => {
    const r = ask({ stock: { ...JPM, next: jan14(timing) }, today, expiration: "2027-02-19" });
    expect.soft(r.state).toBe("count");
    expect.soft(r.notes).toEqual(notes);
  });

  it("says it whatever else there is to say: before a trade is typed, and where there is no count", () => {
    const today = "2027-01-14";
    expect.soft(countPastMoves({ stock: JPM, today }).notes).toEqual([NOT_IN, IF_OUT]);
    expect.soft(ask({ today, price: 307, expiration: "2027-02-19" })).toMatchObject({ state: "on-breakeven", notes: [NOT_IN, IF_OUT] });
  });

  it.each([
    ["the company has announced the one after it: that date is checked by itself", { announced: true, date: "2027-04-13", timing: "before the open" }, [NOT_IN]],
    ["the announced date is that report's own", jan14("before the open"), [NOT_IN, OUT]],
    ["nobody has announced the one after it", { announced: false, checkedOn: "2027-01-14" }, [NOT_IN, OUT]],
  ])("a report listed and still waiting for its move, where %s", (_name, next, notes) => {
    const stock = { ...JPM, next, reports: [{ date: "2027-01-14", move: null, pending: true }, ...reportsOf(MOVES.slice(0, 3))] };
    expect(ask({ stock, today: "2027-01-15", expiration: "2027-05-21" }).notes).toEqual(notes);
  });

  it("on the report's own day, options ending that day still miss a report after the close", () => {
    expect(ask({ stock: { ...JPM, next: jan14("after the close") }, today: "2027-01-14", expiration: "2027-01-14" }).state).toBe("too-early");
  });

  it("takes a date the moves already hold as past, and claims nothing about the one after", () => {
    const stock = { ...JPM, reports: reportsOf([["2027-01-14", 1], ...MOVES.slice(0, 3)]) };
    const r = ask({ stock, today: "2027-01-20", expiration: "2027-02-19" });
    expect.soft(r.state).toBe("count");
    expect.soft(r.notes).toEqual(["Check that your options expire after its next report."]);
  });

  it("a report listed with its close not final is not counted, and is named", () => {
    const stock = { ...JPM, reports: [{ date: "2027-01-14", move: null, pending: true }, ...reportsOf(MOVES.slice(0, 3))], next: { announced: false } };
    const r = ask({ stock, today: "2027-01-14", expiration: "2027-02-19" });
    expect.soft([r.count, r.measured, r.total]).toEqual([1, 3, 4]);
    expect.soft(r.sentence).toMatch(/^After 1 of the 3 reports we can measure, JPM rose/);
    expect.soft(r.notes[0]).toBe("The 14 January report is not in this count yet.");
  });

  it("an expiration already gone is not counted", () => {
    expect(ask({ expiration: "2026-12-23" })).toMatchObject({ state: "expired", count: null, sentence: "That expiration date has passed. There is nothing to count." });
  });
});

describe("rule 1: the landing price is today's price moved, to the cent", () => {
  it("rounds half a cent up, where binary arithmetic alone would round it down", () => {
    // 100.50 x 1.01 = 101.505 exactly, and 101.50499999999999 in floating point.
    const r = ask({ stock: withMoves([1, 0, 0, 0]), price: 100.5, trade: longCall(101, 0.5) });
    expect.soft(r.reports[0].lands).toBe(101.51);
    expect.soft(r.count).toBe(1);
  });

  it("rounds a breakeven to the cent", () => {
    expect.soft(ask({ trade: longCall(305, 1.995) }).bes).toEqual([307]);
    expect.soft(ask({ trade: typed("long-put", [295], 1.995) }).bes).toEqual([293.01]);
  });
});

describe("rule 2: exactly on a breakeven does not count", () => {
  it.each([
    // 100 x 1.1 is 110.00000000000001 in floating point.
    ["above", 10, longCall(108, 2), 110],
    ["below", -10, typed("long-put", [92], 2), 90],
    ["on a sum that binary arithmetic misses", 0.3, longCall(100.1, 0.2), 100.3],
  ])("%s", (_name, move, trade, breakeven) => {
    const r = ask({ stock: withMoves([move, 0, 0, 0]), price: 100, trade });
    expect.soft(r.bes).toEqual([breakeven]);
    expect.soft(r.reports[0].lands).toBe(breakeven);
    expect.soft(r.count).toBe(0);
  });

  it("one cent past does", () => {
    expect(ask({ stock: withMoves([10, 0, 0, 0]), price: 100, trade: longCall(107.99, 2) }).count).toBe(1);
  });
});

describe("rule 3: direction matters", () => {
  it("a 4% fall never counts against a call's breakeven 2% above", () => {
    expect(ask({ stock: withMoves([-4, -4, -4, -4]), trade: longCall(304, 2) }).count).toBe(0);
  });
});

describe("rule 4: two breakevens", () => {
  it("checks both sides, counts a report once, and shows up and down", () => {
    const r = ask({ stock: withMoves([5, -5, 0, 4]), trade: straddle(300, 9) });
    expect.soft([r.count, r.up, r.down]).toEqual([3, 2, 1]);
    expect.soft(r.reports.map((m) => m.past)).toEqual(["up", "down", null, "up"]);
    expect.soft(r.sentence).toContain("2 up, 1 down");
  });

  it("splits a move that stops on one from the move that goes past", () => {
    // Breakevens 291 and 309: +3.0 lands on 309, +3.1 past it.
    const r = ask({ stock: withMoves([3, 3.1, -3, -3.1]), trade: straddle(300, 9) });
    expect([r.count, r.up, r.down]).toEqual([2, 1, 1]);
  });
});

describe("rule 7: today's price outside both breakevens, or on one", () => {
  it.each([
    ["above both", 320, "At $320.00, JPM is already above both of your breakevens. There is nothing to count."],
    ["below both", 280, "At $280.00, JPM is already below both of your breakevens. There is nothing to count."],
  ])("%s", (_name, price, sentence) => {
    expect(ask({ price, trade: straddle(300, 9) })).toMatchObject({ state: "outside", count: null, sentence });
  });

  it.each([
    ["the upper of two", 309, straddle(300, 9)],
    ["the lower of two", 291, straddle(300, 9)],
    ["the only one", 307, longCall(305, 2)],
    ["the only one, to the cent", 307.0049, longCall(305, 2)],
  ])("on %s", (_name, price, trade) => {
    const r = ask({ price, trade });
    expect.soft(r.state).toBe("on-breakeven");
    expect.soft(r.sentence).toMatch(/^At \$\d+\.\d\d, JPM is exactly on your breakeven\. There is nothing to count\.$/);
  });
});

describe("rule 8: a price per share that cannot be right", () => {
  const PER_SHARE = "Is that per share? A price of 1.50 is typed 1.50, not 150.";
  it.each([
    ["nothing paid", longCall(305, 0)],
    ["as much as the stock", longCall(305, 300)],
    ["more than the stock, on a condor", condor(290, 310, 301)],
    ["a put that cost its whole strike", typed("long-put", [5], 5)],
    ["a put spread that cost its whole strike", typed("put-debit", [5], 6)],
    ["a straddle whose lower breakeven would be below nothing", straddle(8, 9)],
    ["a condor whose lower breakeven would be nothing", condor(4, 310, 4)],
  ])("%s: check it, no count", (_name, trade) => {
    expect(ask({ trade })).toMatchObject({ state: "check-price", bes: null, count: null, sentence: "Check the price per share. At that price there is nothing to count." });
  });

  it("asks whether it was typed per share when a spread's price is over a tenth of the stock's, and still counts", () => {
    const r = ask({ trade: condor(290, 310, 150) });
    expect.soft(r).toMatchObject({ state: "count", count: 0, hint: PER_SHARE, bes: [140, 460] });
    expect.soft(ask({ trade: typed("put-credit", [290], 30.01) }).hint).toBe(PER_SHARE);
    expect.soft(ask({ trade: typed("put-credit", [290], 30) }).hint).toBeNull();
  });

  // The PM's ruling of 26 December: a quarter of the stock's price, less what the option is in the money by.
  it.each([
    ["a 305 call at 2.00", longCall(305, 2), false],
    ["the same typed as a contract", longCall(305, 200), true],
    ["a 290 put typed as a contract", typed("long-put", [290], 150), true],
    ["a call at a quarter of the stock's price", longCall(305, 75), false],
    ["a cent over it", longCall(305, 75.01), true],
    ["a call 100 in the money", longCall(200, 102), false],
    ["a put 100 in the money", typed("long-put", [400], 105), false],
    ["a call 100 in the money, a cent over the quarter on top", longCall(200, 175.01), true],
    ["a straddle at 90", straddle(300, 90), false],
  ])("%s", (_name, trade, asked) => {
    const r = ask({ trade });
    expect.soft(r.state).toBe("count");
    expect.soft(r.hint).toBe(asked ? PER_SHARE : null);
  });

  it("refuses a straddle typed as a contract, so there is nothing to ask", () => {
    expect(ask({ trade: straddle(300, 900) })).toMatchObject({ state: "check-price", hint: null });
  });
});

describe("rule 9: a report with no move leaves the total", () => {
  it("counts among the reports it can measure, and pulls no older one up", () => {
    const stock = { ...JPM, reports: [...reportsOf(MOVES.slice(0, 2)), { date: "2026-04-14", move: null }, ...reportsOf(MOVES.slice(3))] };
    const r = ask({ stock });
    expect.soft([r.count, r.measured, r.total]).toEqual([1, 3, 4]);
    expect.soft(r.sentence).toMatch(/^After 1 of the 3 reports we can measure, JPM rose/);
    expect.soft(r.reports[2]).toEqual({ date: "2026-04-14", move: null, lands: null, past: null });
  });

  it("counts a report whose day could not be sourced as listed and not measured", () => {
    const r = ask({ stock: { ...JPM, reports: reportsOf(MOVES.slice(0, 3)), missing: 1 } });
    expect([r.measured, r.total]).toEqual([3, 4]);
  });

  it("with none, says so", () => {
    const stock = { ...JPM, reports: MOVES.map(([date]) => ({ date, move: null })) };
    expect(ask({ stock })).toMatchObject({ state: "no-moves", count: null, sentence: "We cannot measure any of JPM's last reports yet. There is nothing to count." });
  });
});

describe("breakevens given in place of strikes", () => {
  it.each(TRADES)("answer the same: %s", (_name, trade, _legs, bes) => {
    const a = ask({ trade });
    const b = ask({ trade: { kind: trade.kind, breakevens: [...bes].reverse() } });
    expect(b).toEqual(a);
  });
});

describe("what it refuses to read", () => {
  it.each([
    ["no price", { price: undefined }, ["price"]],
    ["a price of zero", { price: 0 }, ["price"]],
    ["a price under a cent", { price: 0.004 }, ["price"]],
    ["a price that is not a number", { price: NaN }, ["price"]],
    ["a price as text", { price: "300" }, ["price"]],
    ["a price over the limit", { price: 1_000_001 }, ["price"]],
    ["a date that does not exist", { expiration: "2027-02-30" }, ["expiration"]],
    ["a kind it does not know", { trade: typed("butterfly", [300], 1) }, ["kind"]],
    ["a kind that is a property of every object", { trade: typed("toString", [300], 1) }, ["kind"]],
    ["a strike of zero", { trade: longCall(0, 1) }, ["strikes"]],
    ["one strike for a condor", { trade: typed("condor", [290], 1) }, ["strikes"]],
    ["two strikes for a call", { trade: typed("long-call", [290, 300], 1) }, ["strikes"]],
    ["a condor's put sold above its call", { trade: condor(310, 290, 1) }, ["strikes"]],
    ["a negative price per share", { trade: longCall(300, -1) }, ["net"]],
    ["one breakeven for a straddle", { trade: { kind: "straddle", breakevens: [300] } }, ["breakevens"]],
    ["two for a call", { trade: { kind: "long-call", breakevens: [300, 310] } }, ["breakevens"]],
    ["the same breakeven twice", { trade: { kind: "straddle", breakevens: [300, 300] } }, ["breakevens"]],
    ["two things wrong", { price: -1, expiration: "soon" }, ["price", "expiration"]],
  ])("%s", (_name, more, fields) => {
    expect(ask(more)).toMatchObject({ state: "invalid", fields, count: null, sentence: null });
  });

  it.each(["2027-13-01","2027-00-10","2027-01-00","2027-01-32","2027-02-30","2027-1-5","2027-01-15T00:00:00Z"])("an expiration of %s, without throwing", (expiration) => {
    expect(ask({ expiration })).toMatchObject({ state: "invalid", fields: ["expiration"] });
  });

  it("needs a day to compare with", () => {
    expect(() => countPastMoves({ stock: JPM })).toThrow(/today/);
  });

  it("takes an iron butterfly: the put and the call sold at one strike", () => {
    expect(ask({ trade: condor(300, 300, 9) }).bes).toEqual([291, 309]);
  });
});

/** A second opinion on the arithmetic, from the calculator's own payoff code, over made-up trades. */
describe("against the payoff calculator, on made-up trades", () => {
  let seed = 4764;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const half = (lo, hi) => lo + next((hi - lo) * 2 + 1) / 2;
  const cents = (lo, hi) => (lo * 100 + next((hi - lo) * 100 + 1)) / 100;
  /** kind -> a made-up trade and the legs that are it. */
  const SHAPES = {
    "long-call": () => ((k, n) => [longCall(k, n), [["c", 1, k, n]]])(half(80, 120), cents(1, 15)),
    "long-put": () => ((k, n) => [typed("long-put", [k], n), [["p", 1, k, n]]])(half(80, 120), cents(1, 15)),
    "call-debit": () => ((k, n) => [typed("call-debit", [k], n), [["c", 1, k, n], ["c", -1, k + 30, 0]]])(half(80, 110), cents(1, 25)),
    "call-credit": () => ((k, n) => [typed("call-credit", [k], n), [["c", -1, k, n], ["c", 1, k + 30, 0]]])(half(80, 110), cents(1, 25)),
    "put-debit": () => ((k, n) => [typed("put-debit", [k], n), [["p", 1, k, n], ["p", -1, k - 30, 0]]])(half(90, 120), cents(1, 25)),
    "put-credit": () => ((k, n) => [typed("put-credit", [k], n), [["p", -1, k, n], ["p", 1, k - 30, 0]]])(half(90, 120), cents(1, 25)),
    straddle: () => ((k, n) => [straddle(k, n), [["c", 1, k, n], ["p", 1, k, 0]]])(half(80, 120), cents(1, 30)),
    condor: () => ((p, c, n) => [condor(p, c, n), [["p", 1, p - 20, 0], ["p", -1, p, n], ["c", -1, c, 0], ["c", 1, c + 20, 0]]])(half(81, 95), half(105, 119), cents(1, 14)),
  };

  it.each(Object.keys(KINDS))("%s: the same breakevens, and a report counts exactly when the payoff has changed sides", (kind) => {
    let counted = 0;
    for (let n = 0; n < 400; n++) {
      const [trade, legs] = SHAPES[kind]();
      const price = cents(70, 130);
      const moves = [0, 1, 2, 3].map(() => (next(601) - 300) / 10);
      const r = ask({ stock: withMoves(moves), price, trade });
      if (r.state !== "count") continue;
      counted++;
      const position = { stockUnits: 0, legs };
      const what = JSON.stringify({ trade, price, moves });
      expect(r.bes, what).toEqual(positionStats(position, price).breakEvens.map((b) => Math.round(b * 100) / 100));
      const today = Math.sign(payoffAt(position, price, price));
      expect(r.count, what).toBe(r.reports.filter((m) => Math.sign(payoffAt(position, price, m.lands)) === -today).length);
      for (const m of r.reports.filter((x) => x.past)) expect(payoffAt(position, price, m.lands) > 0 ? "makes money" : "loses", what).toBe(r.outcome);
    }
    expect(counted, "enough of the made-up trades were countable for this to mean something").toBeGreaterThan(100);
  });
});

describe("where it can be imported", () => {
  const entry = (name) => fileURLToPath(new URL(name, import.meta.url));
  // platform "browser" fails on any node: import, which is what a page's script and the Worker both cannot carry.
  const bundle = async (...names) => build({ entryPoints: names.map(entry), bundle: true, format: "esm", platform: "browser", outdir: "out", metafile: true, write: false, legalComments: "none", logLevel: "silent" });

  it("goes into a tool page's script past the gate that bars network, address and form words", async () => {
    const [out] = (await bundle("./count.mjs")).outputFiles;
    expect(toolBundleFailures([{ url: "/js/blog-x.js", js: out.text }])).toEqual([]);
  });

  it("carries no node: module and no playable or blog code, so the Worker can import all of it", async () => {
    const r = await bundle("./count.mjs", "./stocks.mjs", "./answer.mjs");
    expect(Object.keys(r.metafile.inputs).filter((p) => /src\/(playables|blog)\/|node:/.test(p))).toEqual([]);
  });
});

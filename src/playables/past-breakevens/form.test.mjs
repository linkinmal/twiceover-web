import { describe, expect, it } from "vitest";
import { KINDS } from "../../report-count/count.mjs";
import { MESSAGES, TRADES, readForm } from "./form.mjs";
import { TODAY, stockOf } from "./stocks.fixture.mjs";

const JPM = stockOf("JPM");
const FORM = { kind: "condor", price: "300", expires: "2027-01-15", k1: "290", k2: "310", net: "1.50" };
const read = (change = {}) => readForm({ ...FORM, ...change }, { stock: JPM, today: TODAY });

describe("the boxes of each kind of trade", () => {
  it("names the kinds the shared count knows, in one order, with a label for each strike it asks for", () => {
    expect(Object.keys(TRADES)).toEqual(Object.keys(KINDS));
    for (const [id, t] of Object.entries(TRADES)) expect.soft(t.strikes.length, id).toBe(KINDS[id].strikes);
  });
  it.each([
    [{}, 1, 0, 1, "loses"],
    [{ kind: "long-call", k1: "305", net: "2" }, 1, 1, 0, "makes money"],
    [{ kind: "call-debit", k1: "300", net: "4" }, 1, 1, 0, "makes money"],
    [{ kind: "put-debit", k1: "300", net: "4" }, 1, 0, 1, "makes money"],
    [{ kind: "put-credit", k1: "290", net: "1" }, 1, 0, 1, "loses"],
    [{ kind: "straddle", k1: "300", net: "9" }, 1, 0, 1, "makes money"],
    [{ kind: "long-call", k1: "290", net: "3" }, 1, 0, 1, "loses"],
  ])("the PM's seven trades typed in: %o", (change, count, up, down, outcome) => {
    const { result, messages } = read(change);
    expect.soft(messages).toEqual({});
    expect.soft([result.count, result.up, result.down, result.outcome]).toEqual([count, up, down, outcome]);
  });
});

describe("a bad box", () => {
  it.each([
    [{ price: "abc" }, { price: MESSAGES.low }],
    [{ price: "0" }, { price: MESSAGES.low }],
    [{ net: "0.004" }, { net: MESSAGES.low }],
    [{ k1: "-5" }, { k1: MESSAGES.low }],
    [{ k2: "0,125" }, { k2: MESSAGES.comma }],
    [{ price: "1000001" }, { price: MESSAGES.high }],
    [{ k1: "311" }, { k2: MESSAGES.order }],
    [{ expires: "2026-12-24" }, { expires: MESSAGES.past }],
    [{ net: "300" }, { net: MESSAGES.perShare }],
    [{ net: "295" }, { net: MESSAGES.noBreakeven }],
    [{ kind: "long-put", k1: "290", net: "290" }, { net: MESSAGES.noBreakeven }],
    [{ price: "x", net: "y" }, { price: MESSAGES.low, net: MESSAGES.low }],
  ])("%o says so under its own box and gives no picture", (change, messages) => {
    expect(read(change)).toEqual({ messages, trade: null, result: null });
  });
  it("is judged while others are empty, and an empty box is not called wrong", () => {
    expect(read({ price: "", k2: "280" })).toEqual({ messages: { k2: MESSAGES.order }, trade: null, result: null });
    expect(read({ price: " ", expires: "", k1: "", k2: "", net: "" }).messages).toEqual({});
  });
  it("waits for a date half typed: no date, or a year on its way to 2027", () => {
    for (const expires of ["", "0002-01-15", "0202-01-15", "2027-02-30"]) expect.soft(read({ expires }), expires).toEqual({ messages: {}, trade: null, result: null });
  });
  it("takes the call price of a condor as given and the second strike of any other trade as not there", () => {
    expect(read({ kind: "long-call", k1: "305", k2: "junk", net: "2" }).result.count).toBe(1);
  });
});

describe("a good form", () => {
  it("reads a decimal comma and outer spaces, and today is still in time", () => {
    const { trade, result } = read({ kind: "straddle", k1: " 300 ", net: "9,5", expires: TODAY });
    expect.soft(trade).toEqual({ kind: "straddle", strikes: [300], net: 9.5, price: 300, expires: TODAY });
    expect.soft(result.state).toBe("too-early");
  });
  it("never reaches a state the page has no picture for: whatever passes the boxes, the count accepts", () => {
    const prices = ["0.01", "0.02", "1", "9.05", "100.1", "1200", "1000000"];
    let good = 0;
    for (const kind of Object.keys(TRADES)) for (const price of prices) for (const k1 of prices) for (const net of ["0.01", "0.015", "0.5", "9.05", "110"]) {
      const { result } = read({ kind, price, k1, k2: k1, net });
      if (!result) continue;
      good++;
      if (!["count", "outside", "on-breakeven"].includes(result.state)) expect.soft(result.state, JSON.stringify({ kind, price, k1, net })).toBe("count");
    }
    expect(good).toBeGreaterThan(500);
  });
});

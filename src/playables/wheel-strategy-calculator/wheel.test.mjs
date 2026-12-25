import { describe, expect, it } from "vitest";
import { EXAMPLE, FIELDS_FOR, MESSAGES, PATHS, centsOf, readWheel, runWheel, validateWheel, whyKey } from "./wheel.mjs";

const base = { ...EXAMPLE };
const run = (over) => runWheel({ ...base, ...over });

describe("the opening example (definition: opening state)", () => {
  const r = runWheel(EXAMPLE);
  it("is valid and prints the definition's figures", () => {
    expect(r.ok).toBe(true);
    expect(r).toMatchObject({ path: "holding", putPremium: 300, callPremium: 300, premium: 600, cycles: 7, stock: -500, net: 100, cashPerPut: 5000, breakEvenC: 4400 });
  });
});

describe("the three paths", () => {
  it("never assigned: puts only, no stock, no calls counted", () => {
    const r = run({ path: "never" });
    expect(r).toMatchObject({ putPremium: 300, callPremium: 0, premium: 300, cycles: 3, stock: 0, net: 300, breakEvenC: null });
    expect(r.inputs.calls).toBe(0);
  });
  it("called away: the stock result is the call strike less the put strike", () => {
    expect(run({ path: "called" })).toMatchObject({ premium: 600, cycles: 7, stock: 100, net: 700, breakEvenC: null });
    expect(run({ path: "called", callStrike: 48 })).toMatchObject({ stock: -200, net: 400 });
    expect(run({ path: "called", callStrike: 50 })).toMatchObject({ stock: 0, net: 600 });
  });
  it("still holding: the stock result is the price now less the put strike", () => {
    expect(run({ stockEnd: 41 })).toMatchObject({ stock: -900, net: -300, breakEvenC: 4400 });
    expect(run({ stockEnd: 0 })).toMatchObject({ stock: -5000, net: -4400 });
    expect(run({ stockEnd: 44 })).toMatchObject({ stock: -600, net: 0 });
  });
  it("one contract: cents a share are dollars a contract, exactly", () => {
    const r = run({ putStrike: 123.45, putPremium: 0.07, puts: 52, callStrike: 99999.99, callPremium: 12.34, calls: 52, stockEnd: 0.01 });
    expect(r).toMatchObject({ putPremium: 364, callPremium: 64168, premium: 64532, cycles: 104, stock: 1 - 12345, cashPerPut: 12345 });
    expect(r.net).toBe(64532 + 1 - 12345);
  });
});

describe("breakeven (path 3 only)", () => {
  it("is the put strike less all the premium, per share", () => {
    expect(run({}).breakEvenC).toBe(4400);
  });
  it("is null when the premium covers the whole strike, including exactly", () => {
    expect(run({ putStrike: 6, putPremium: 1, puts: 3, callPremium: 0.75, calls: 4 }).breakEvenC).toBe(null); // 600 − 600 = 0
    expect(run({ putStrike: 6.01, putPremium: 1, puts: 3, callPremium: 0.75, calls: 4 }).breakEvenC).toBe(1);
    expect(run({ putStrike: 5, putPremium: 1, puts: 3 }).breakEvenC).toBe(null);
  });
  it("is null off path 3", () => {
    expect(run({ path: "never" }).breakEvenC).toBe(null);
    expect(run({ path: "called" }).breakEvenC).toBe(null);
  });
});

describe("input rules", () => {
  it("rounds prices to the cent, half up, before checking", () => {
    expect(centsOf(1.005)).toBe(101);
    expect(centsOf(1.004)).toBe(100);
    expect(centsOf(0.005)).toBe(1);
    expect(run({ putPremium: 0.004 }).errors).toEqual({ putPremium: MESSAGES.putPremium });
    expect(run({ putPremium: 0.005 }).ok).toBe(true);
  });
  it("refuses a put premium at or above the put strike, accepts one a cent below", () => {
    expect(run({ putPremium: 50 }).errors).toEqual({ putPremium: MESSAGES.putPremium });
    expect(run({ putPremium: 50.01 }).errors).toEqual({ putPremium: MESSAGES.putPremium });
    expect(run({ putPremium: 49.99 }).ok).toBe(true);
  });
  it("never measures the premium against a bad strike", () => {
    expect(run({ putStrike: 0, putPremium: 900 }).errors).toEqual({ putStrike: MESSAGES.strike });
    expect(run({ putStrike: 100000.01, putPremium: 900 }).errors).toEqual({ putStrike: MESSAGES.strike });
    expect(run({ putStrike: NaN, putPremium: 100000.01 }).errors).toEqual({ putStrike: MESSAGES.strike, putPremium: MESSAGES.putPremium });
  });
  it("counts are whole numbers from 1 to 52", () => {
    for (const n of [0, 53, 3.5, -1, NaN]) expect(run({ puts: n }).errors).toEqual({ puts: MESSAGES.count });
    for (const n of [0, 53, 3.5]) expect(run({ calls: n }).errors).toEqual({ calls: MESSAGES.count });
    expect(run({ puts: 1, calls: 52 }).ok).toBe(true);
    expect(run({ puts: 1, calls: 1 }).cycles).toBe(2);
  });
  it("the stock price now runs from $0 to $100,000", () => {
    expect(run({ stockEnd: 0 }).ok).toBe(true);
    expect(run({ stockEnd: 100000 }).ok).toBe(true);
    expect(run({ stockEnd: 100000.01 }).errors).toEqual({ stockEnd: MESSAGES.stockEnd });
    expect(run({ stockEnd: -0.01 }).errors).toEqual({ stockEnd: MESSAGES.stockEnd });
  });
  it("the call strike and premium run above $0 to $100,000", () => {
    expect(run({ callStrike: 0 }).errors).toEqual({ callStrike: MESSAGES.strike });
    expect(run({ callPremium: 0.004 }).errors).toEqual({ callPremium: MESSAGES.callPremium });
    expect(run({ callPremium: 100000 }).ok).toBe(true);
    expect(run({ callPremium: 100000.01 }).errors).toEqual({ callPremium: MESSAGES.callPremium });
  });
  it("a path never reads or checks the boxes it does not use", () => {
    expect(run({ path: "never", callStrike: NaN, callPremium: NaN, calls: NaN, stockEnd: NaN }).ok).toBe(true);
    expect(run({ path: "called", stockEnd: NaN }).ok).toBe(true);
    expect(run({ path: "holding", stockEnd: NaN }).ok).toBe(false);
    expect(FIELDS_FOR.never).toEqual(["putStrike", "putPremium", "puts"]);
  });
  it("marks every bad box at once", () => {
    const v = validateWheel({ path: "holding", putStrike: 0, putPremium: 0, puts: 0, callStrike: 0, callPremium: 0, calls: 0, stockEnd: -1 });
    expect(Object.keys(v.errors).sort()).toEqual(["callPremium", "callStrike", "calls", "putPremium", "putStrike", "puts", "stockEnd"]);
  });
  it("refuses an unknown path", () => {
    expect(() => run({ path: "sideways" })).toThrow();
    expect(PATHS.map((p) => p.id)).toEqual(["never", "called", "holding"]);
  });
});

describe("readWheel, from typed text", () => {
  const texts = { putStrike: "50", putPremium: "1", puts: "3", callStrike: "51", callPremium: "0.75", calls: "4", stockEnd: "45" };
  it("reads the shared way: a comma decimal, outer spaces, 3.0 as 3", () => {
    expect(readWheel("holding", { ...texts, callPremium: "0,75", puts: " 3.0 " })).toMatchObject({ ok: true, premium: 600, net: 100 });
  });
  it("reads a thousands separator, and refuses a comma that could be either with the box's own message (#4368)", () => {
    expect(readWheel("holding", { ...texts, putStrike: "1,250" })).toMatchObject({ ok: true, inputs: { putStrikeC: 125000 } });
    expect(readWheel("holding", { ...texts, putStrike: "0,500" }).errors).toEqual({ putStrike: MESSAGES.strike });
  });
  it("refuses signs, exponents, inner spaces and a typed $ with the box's own message", () => {
    for (const bad of ["-50", "+50", "5e1", "5 0", "$50", "abc", ""]) expect(readWheel("holding", { ...texts, putStrike: bad }).errors).toEqual({ putStrike: MESSAGES.strike });
  });
  it("ignores junk in a box the path does not use", () => {
    expect(readWheel("never", { ...texts, callStrike: "abc", calls: "0,500", stockEnd: "" })).toMatchObject({ ok: true, premium: 300 });
  });
});

describe("whyKey picks one rule per case", () => {
  const cases = [
    [{ path: "never" }, "never"],
    [{ path: "called" }, "called-up"],
    [{ path: "called", callStrike: 50 }, "called-flat"],
    [{ path: "called", callStrike: 49 }, "called-down"],
    [{ stockEnd: 52 }, "holding-up"],
    [{ stockEnd: 50 }, "holding-flat"],
    [{ stockEnd: 43 }, "holding-fall-bigger"],
    [{ stockEnd: 44 }, "holding-fall-equal"],
    [{ stockEnd: 45 }, "holding-fall-covered"],
  ];
  for (const [over, key] of cases) it(key, () => expect(whyKey(run(over))).toBe(key));
});

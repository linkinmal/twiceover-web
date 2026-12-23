import { describe, expect, it } from "vitest";
import { EXAMPLE, runWheel } from "./wheel.mjs";
import { breakEvenHtml, callNoteHtml, cashHtml, dollars, headlineHtml, pathHtml, perShare, resultHtml, resultLine, signed, waterfallLabel, waterfallSteps, waterfallSvg, whyHtml } from "./wheel-view.mjs";

const run = (over = {}) => runWheel({ ...EXAMPLE, ...over });
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/\u2060/g, "");

describe("money as printed", () => {
  it("whole dollars a contract, grouped, signed with U+2212", () => {
    expect(dollars(600)).toBe("$600");
    expect(dollars(1234567)).toBe("$1,234,567");
    expect(signed(100)).toBe("+$100");
    expect(signed(-5000)).toBe("−$5,000");
    expect(signed(0)).toBe("$0");
  });
  it("dollars a share from cents, two decimals, grouped", () => {
    expect(perShare(100)).toBe("$1.00");
    expect(perShare(4400)).toBe("$44.00");
    expect(perShare(125050)).toBe("$1,250.50");
    expect(perShare(7)).toBe("$0.07");
    expect(perShare(0)).toBe("$0.00");
    expect(perShare(10000000)).toBe("$100,000.00");
  });
});

describe("the PM's result line", () => {
  it("reads word for word at the opening state", () => {
    expect(resultLine(run())).toBe("Premium collected: $600 over 7 cycles. Stock result: −$500. Net: +$100, on your inputs.");
    expect(text(resultHtml(run()))).toBe(resultLine(run()));
  });
  it("says cycle for one, and $0 with no sign", () => {
    expect(resultLine(run({ path: "never", puts: 1 }))).toBe("Premium collected: $100 over 1 cycle. Stock result: $0. Net: +$100, on your inputs.");
  });
  it("never says income, yield or return, and nothing annualized", () => {
    for (const r of [run(), run({ path: "never" }), run({ path: "called" }), run({ stockEnd: 0 })]) {
      const all = [resultHtml(r), headlineHtml(r), pathHtml(r), whyHtml(r), cashHtml(r), breakEvenHtml(r), waterfallLabel(r)].join(" ");
      expect(all).not.toMatch(/\b(income|yield|return|annual|annualized|a year|per year|buy|sell|should|recommend|suitable|advice)\b/i);
    }
  });
});

describe("headline and path sentence", () => {
  it("keeps a sign and its amount on one line", () => {
    expect(headlineHtml(run())).toContain("\u2212\u2060$500");
    expect(resultHtml(run())).toContain("+\u2060$100");
  });
  it("headline sets the premium beside the stock", () => {
    expect(text(headlineHtml(run()))).toBe("Premium $600. Stock −$500.");
  });
  it("states the whole path", () => {
    expect(text(pathHtml(run()))).toBe("3 puts with a $50.00 strike are sold for $1.00 a share each. The last one is assigned: 100 shares at $50.00, $5,000. Then 4 calls with a $51.00 strike are sold for $0.75 a share each. Every one expires, and the shares are still held, now at $45.00.");
    expect(text(pathHtml(run({ path: "called", puts: 1, calls: 1 })))).toBe("1 put with a $50.00 strike is sold for $1.00 a share. It is assigned: 100 shares at $50.00, $5,000. Then 1 call with a $51.00 strike is sold for $0.75 a share. It is exercised: the shares go at $51.00.");
    expect(text(pathHtml(run({ path: "never" })))).toBe("3 puts with a $50.00 strike are sold for $1.00 a share each. Every one expires with the stock above the strike, so the shares are never bought.");
  });
});

describe("why, cash and breakeven lines", () => {
  const cases = [
    [{ path: "never" }, "No put was assigned, so the premium is the whole result."],
    [{ path: "called" }, "The shares cost $50.00 and went at $51.00, so the stock added $100."],
    [{ path: "called", callStrike: 50 }, "The shares cost $50.00 and went at $50.00, so the stock added nothing."],
    [{ path: "called", callStrike: 48 }, "The shares cost $50.00 and went at $48.00, so the stock took $200."],
    [{ stockEnd: 52 }, "The stock is above the $50.00 paid, so it adds $200 to the premium."],
    [{ stockEnd: 50 }, "The stock is back at the $50.00 paid, so the net is the premium."],
    [{ stockEnd: 41 }, "The stock's fall, $900, is bigger than all the premium together, $600."],
    [{ stockEnd: 44 }, "The stock's fall, $600, is exactly all the premium together."],
    [{ stockEnd: 45 }, "The premium, $600, still covers the stock's fall of $500."],
  ];
  for (const [over, want] of cases) it(want, () => expect(text(whyHtml(run(over)))).toBe("Why. " + want));
  it("cash set aside on every path", () => {
    expect(text(cashHtml(run({ path: "never", putStrike: 1250 })))).toBe("Cash set aside. $125,000 while a put is open: the strike times 100 shares.");
  });
  it("breakeven on path 3 only, both ways", () => {
    expect(text(breakEvenHtml(run()))).toBe("Breakeven. The net is zero if the stock ends at $44.00: the put strike less all the premium, per share, often called the adjusted cost basis.");
    expect(text(breakEvenHtml(run({ putStrike: 6 })))).toBe("Breakeven. The premium adds up to the whole put strike or more, so the net does not fall below zero at any stock price.");
    expect(breakEvenHtml(run({ path: "never" }))).toBe("");
    expect(breakEvenHtml(run({ path: "called" }))).toBe("");
  });
});

describe("the note when the stock is above the call strike (path 3)", () => {
  it("says a call at that strike would have been exercised", () => {
    expect(text(callNoteHtml(run({ stockEnd: 60 })))).toBe("Note. At $60.00, a $51.00 call would be exercised at expiration, so the shares would go at $51.00. Pick Called away to see that.");
  });
  it("is empty at or below the call strike, and off path 3", () => {
    expect(callNoteHtml(run({ stockEnd: 51 }))).toBe("");
    expect(callNoteHtml(run({ stockEnd: 51.01 }))).not.toBe("");
    expect(callNoteHtml(run({ path: "called", stockEnd: 60 }))).toBe("");
    expect(callNoteHtml(run({ path: "never", stockEnd: 60 }))).toBe("");
  });
  it("leaves the figures as typed", () => {
    expect(run({ stockEnd: 60 })).toMatchObject({ stock: 1000, net: 1600 });
  });
});

describe("the waterfall", () => {
  it("four bars that add up: puts, calls, stock, then the net from zero", () => {
    expect(waterfallSteps(run())).toEqual([
      ["Puts", 0, 300, "d"],
      ["Calls", 300, 600, "d"],
      ["Stock", 600, 100, "d"],
      ["Net", 0, 100, "tot"],
    ]);
  });
  it("labels each bar with its own signed amount, and colours by sign", () => {
    const svg = waterfallSvg(run({ stockEnd: 41 }));
    const labels = [...svg.matchAll(/class="wt"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(labels).toEqual(["+$300", "+$300", "−$900", "−$300"]);
    const classes = [...svg.matchAll(/<rect class="(\w+)"/g)].map((m) => m[1]);
    expect(classes).toEqual(["wg", "wg", "wl", "wn1"]);
  });
  it("prints $0 bars on path 1, and keeps every bar inside the box when the net is below zero", () => {
    const labels = [...waterfallSvg(run({ path: "never" })).matchAll(/class="wt"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(labels).toEqual(["+$300", "$0", "$0", "+$300"]);
    const svg = waterfallSvg(run({ stockEnd: 0 }), 330);
    for (const m of svg.matchAll(/<rect class="\w+" x="[\d.]+" y="([\d.-]+)" width="[\d.]+" height="([\d.]+)"/g)) {
      expect(+m[1]).toBeGreaterThanOrEqual(20);
      expect(+m[1] + +m[2]).toBeLessThanOrEqual(270 - 46 + 0.1);
    }
  });
  it("says the four numbers in words for a reader without the drawing", () => {
    expect(waterfallLabel(run())).toBe("One contract: puts plus $300; calls plus $300; stock minus $500; net $100.");
    expect(waterfallLabel(run({ stockEnd: 41 }))).toBe("One contract: puts plus $300; calls plus $300; stock minus $900; net minus $300.");
  });
});

/** The prose scan's marks: "™" and "℠" beside a name we know (stock-analyst-platform#4594). */
import { describe, expect, it } from "vitest";
import { barredReason, barredValues, contactReason } from "./barred.mjs";

/** "VIX" as "ⓋⒾⓍ": the letters and digits of a text as circled ones, which fold back to it. */
const circled = (s) =>
  s.replace(/[A-Za-z0-9]/g, (c) => {
    const at = c.charCodeAt(0);
    if (/[A-Z]/.test(c)) return String.fromCodePoint(0x24b6 + at - 65);
    if (/[a-z]/.test(c)) return String.fromCodePoint(0x24d0 + at - 97);
    return c === "0" ? "⓪" : String.fromCodePoint(0x2460 + at - 49);
  });
const NAMES = ["VIX", "volatility index", "S&P", "S&P 500", "SPX", "Standard & Poor", "OECD", "leading indicator", "GDPNow", "breakeven inflation", "credit spread", "HY OAS", "VXV", "fear gauge", "financial stress", "Sahm", "recession probability", "expected inflation"];

describe("a trade mark beside an index's name", () => {
  it.each([
    "The S&P 500™ leads, and the sector follows.",
    "The S&P 500℠ leads.",
    "The S&P 500™ rose over the last 3 months.",
    "The S&P® 500 leads.",
    "The S&P™ 500 leads.",
    "It tracks the S&P 500®.",
    "The CBOE VIX3M™ is another index.",
  ])("is no value: %s", (text) => {
    expect(barredReason(text)).toBeNull();
  });

  it.each(NAMES.flatMap((name) => ["™", "℠"].map((mark) => [`${name}${mark}`])))("%s with a value beside it is refused, in plain letters and in circled ones", (marked) => {
    for (const text of [`The ${marked} stood at 14.62.`, `The ${circled(marked)} stood at 14.62.`, `At 14.62 the ${circled(marked)} fell.`, `The ${circled(marked)} stood at ${circled("14")}.`]) {
      expect.soft(barredReason(text), text).toMatch(/^states a value beside /);
    }
  });

  it.each([
    ["beside the figure", "The S&P 500™ closed at 6,123.45™."],
    ["between a name's end and its figure", "The S&P 500™6,123.45 close."],
    ["after a full stop, where a space would end the sentence", `The ${circled("VIX")} closed.™14.62`],
    ["between two figures, where nothing at all would join them", `1™${circled("14")}.62`],
  ])("hides no value %s", (_where, text) => {
    const values = barredValues([{ key: "vix", latest: { value: "14.62" } }]);
    expect(barredReason(text, values)).not.toBeNull();
  });

  it("stands for no letters of an address", () => {
    expect.soft(contactReason("Write to desk@example.™ today.")).toBe("carries an email address");
    expect.soft(contactReason(`Read ${circled("example.com")}™ today.`)).toBe("carries a web address");
  });
});

describe("a reason", () => {
  it("is in our own words: not the figure, the sentence or the citation it is about", () => {
    const values = barredValues([{ key: "sp500", latest: { value: "6123.45" } }]);
    expect.soft(barredReason("Near 6,123.45 the price holds.", values)).toBe("repeats a barred reading (sp500)");
    expect.soft(barredReason("The VIXzzz is at 14.")).toBe("states a value beside the VIX");
    expect.soft(barredReason("", [], [{ role: "rsi" }, { role: "vix)\nzzz" }])).toBe("cites a barred reading (vix)");
  });
});

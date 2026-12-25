// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { UNDER_LINE, countPastMoves } from "../../report-count/count.mjs";
import { TRADES, readForm } from "./form.mjs";
import { MADE_UP, chartLabel, chartSvg, distances, figureHtml, tradeLine } from "./view.mjs";
import { STOCKS, TODAY, stockOf } from "./stocks.fixture.mjs";

const FORM = { kind: "condor", price: "300", expires: "2027-02-19", k1: "290", k2: "310", net: "1.50" };
const ask = (change = {}, stock = stockOf("JPM")) => {
  const { trade, result } = readForm({ ...FORM, ...change }, { stock, today: TODAY });
  if (!result) throw new Error("the test's form must be good");
  return { trade, r: result };
};
const parse = (html) => new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
const svg = (r, size = "phone") => parse(chartSvg(r, size));
const num = (n, a) => Number(n.getAttribute(a));

describe("the trade line", () => {
  it.each([
    [{}, "JPM at $300.00: iron condor, sold 290 put, 310 call, collected $1.50, expires 19 Feb"],
    [{ kind: "long-call", k1: "305", net: "2" }, "JPM at $300.00: 305 call, paid $2.00, expires 19 Feb"],
    [{ kind: "long-put", k1: "292.5", net: "2" }, "JPM at $300.00: 292.50 put, paid $2.00, expires 19 Feb"],
    [{ kind: "long-call", price: "9", k1: "9.055", net: "0.1" }, "JPM at $9.00: 9.06 call, paid $0.10, expires 19 Feb"],
    [{ kind: "call-debit", k1: "300", net: "4" }, "JPM at $300.00: call debit spread, bought the 300, paid $4.00, expires 19 Feb"],
    [{ kind: "call-credit", k1: "310", net: "1" }, "JPM at $300.00: call credit spread, sold the 310, collected $1.00, expires 19 Feb"],
    [{ kind: "put-debit", k1: "300", net: "4" }, "JPM at $300.00: put debit spread, bought the 300, paid $4.00, expires 19 Feb"],
    [{ kind: "put-credit", k1: "290", net: "1" }, "JPM at $300.00: put credit spread, sold the 290, collected $1.00, expires 19 Feb"],
    [{ kind: "straddle", k1: "300", net: "9" }, "JPM at $300.00: 300 straddle, paid $9.00, expires 19 Feb"],
    [{ price: "1250", k1: "1100", k2: "1400" }, "JPM at $1,250.00: iron condor, sold 1100 put, 1400 call, collected $1.50, expires 19 Feb"],
  ])("%o", (change, said) => {
    const { trade, r } = ask(change);
    expect(tradeLine(r, trade, TODAY)).toBe(said);
  });
  it("gives the year once the date is more than 330 days away", () => {
    for (const [expires, end] of [["2027-11-20", "20 Nov"], ["2027-11-21", "21 Nov 2027"]]) {
      const { trade, r } = ask({ expires });
      expect.soft(tradeLine(r, trade, TODAY)).toMatch(new RegExp(`expires ${end}$`));
    }
  });
});

describe("the chart", () => {
  it("draws one solid bar for each report counted, and no other, on every stock and kind in both drawings", () => {
    let solid = 0;
    for (const stock of STOCKS) for (const kind of Object.keys(TRADES)) for (const net of ["1.5", "6", "14"]) {
      const { r } = ask({ kind, k1: kind === "condor" ? "290" : "300", net }, stock);
      expect.soft(r.state).toBe("count");
      for (const size of ["phone", "wide"]) {
        // Counted in the text: parsing each of these drawings took most of this folder's test time.
        const bars = (cls) => chartSvg(r, size).split(`class="${cls}"`).length - 1;
        if (bars("pb-past") !== r.count || bars("pb-past") + bars("pb-in") !== r.measured) expect.soft([stock.symbol, kind, net, size]).toBe("bars that equal the count");
      }
      solid += r.count;
    }
    expect(solid).toBeGreaterThan(50);
  });
  it("puts the oldest report on the left and the newest on the right", () => {
    expect([...svg(ask().r).querySelectorAll(".pb-date")].map((n) => n.textContent)).toEqual(["13 Jan", "14 Apr", "14 Jul", "13 Oct"]);
  });
  it("shows a bar that only just crosses at least 4 units past its line", () => {
    // -4.2% on $300.00 lands at $287.40, ten cents past $287.50.
    const d = svg(ask({ k1: "289" }).r);
    const bar = d.querySelector(".pb-past");
    const lower = Math.max(...[...d.querySelectorAll(".pb-be")].map((n) => num(n, "y1")));
    expect(num(bar, "y") + num(bar, "height") - lower).toBeCloseTo(4, 1);
  });
  it("keeps every inside bar short of the lines, and draws the lines after the bars", () => {
    const d = svg(ask().r);
    const [upper, lower] = [...d.querySelectorAll(".pb-be")].map((n) => num(n, "y1")).sort((a, b) => a - b);
    for (const b of d.querySelectorAll(".pb-in")) expect.soft(num(b, "y") > upper && num(b, "y") + num(b, "height") < lower).toBe(true);
    const marks = [...d.querySelector("svg").children].map((n) => n.getAttribute("class"));
    expect(marks.indexOf("pb-be")).toBeGreaterThan(marks.lastIndexOf("pb-past"));
  });
  it("shades from one breakeven to the far edge: all of the ground on the near side of a call's", () => {
    const { r } = ask({ kind: "long-call", k1: "305", net: "2" });
    const d = svg(r);
    const ground = d.querySelector(".pb-ground");
    expect.soft(num(ground, "y")).toBe(num(d.querySelector(".pb-be"), "y1"));
    expect.soft(num(ground, "y") + num(ground, "height")).toBeCloseTo(164, 1);
  });
  it("leaves a breakeven over twice the longest move off the chart and points to it", () => {
    const near = ask({ kind: "long-call", k1: "324", net: "1.20" }).r; // 8.40% away, twice 4.2
    expect.soft(distances(near)[0].off).toBe(false);
    const { r } = ask({ kind: "long-call", k1: "340", net: "2" });
    const d = svg(r);
    expect.soft(d.querySelectorAll(".pb-be")).toHaveLength(0);
    expect.soft(d.textContent).toContain("$342.00↑ +14.00%");
    expect.soft(num(d.querySelector(".pb-ground"), "y")).toBe(2);
  });
  it("rounds a distance on an exact half away from zero, and keeps a breakeven at exactly twice the longest move", () => {
    const at = (price, be, moves = [1]) => distances({ price, bes: [be], reports: moves.map((move) => ({ move })) })[0];
    expect.soft(at(400, 415.34).said).toBe("+3.84%"); // 3.835
    expect.soft(at(400, 384.66).said).toBe("−3.84%");
    expect.soft(at(100, 100).said).toBe("0.00%");
    expect.soft([at(100, 105, [2.5]).off, at(100, 105.01, [2.5]).off, at(100, 95, [-2.5]).off, at(100, 94.99, [-2.5]).off]).toEqual([false, true, false, true]);
    expect.soft([at(100, 102, [0.3]).off, at(100, 102.01, [0.3]).off]).toEqual([false, true]);
  });
  it("keeps the gutter's labels apart when the breakevens sit on today's price", () => {
    const d = svg(ask({ kind: "straddle", k1: "300", net: "0.10" }).r);
    const ys = [...d.querySelectorAll(".pb-tag")].map((n) => num(n, "y")).sort((a, b) => a - b);
    expect.soft(ys).toHaveLength(3);
    for (let i = 1; i < ys.length; i++) expect.soft(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(28.9);
  });
  it("never runs a breakeven line through a hollow bar's figure, however close the two breakevens are", () => {
    const attrs = (drawing, cls, a) => [...drawing.matchAll(new RegExp(`class="${cls}"[^>]* ${a}="([\\d.-]+)"`, "g"))].map((m) => Number(m[1]));
    let pairs = 0;
    for (const stock of STOCKS) for (const below of [0.1, 0.4, 0.8, 1.2, 1.8, 2.6, 4]) for (const above of [0.1, 0.4, 0.8, 1.2, 1.8, 2.6, 4]) {
      const { r } = ask({ k1: String(300 - 3 * below), k2: String(300 + 3 * above), net: "0.10" }, stock);
      for (const [size, height] of [["phone", 13], ["wide", 16]]) {
        const drawing = chartSvg(r, size);
        // A digit is about 0.72 of its size tall and stands on its baseline.
        for (const base of attrs(drawing, "pb-v", "y")) for (const y of attrs(drawing, "pb-be", "y1")) {
          pairs++;
          if (y > base - height * 0.72 && y < base) expect.soft([stock.symbol, below, above, size, base, y]).toBe("a line clear of the figure");
        }
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });
  it("puts the higher of two prices above the lower when both are off the chart on one side", () => {
    const printed = (price) => [...svg(ask({ price }).r).querySelectorAll(".pb-tag")].sort((a, b) => num(a, "y") - num(b, "y")).map((n) => n.textContent);
    expect.soft(printed("200")).toEqual(["$311.50", "$288.50", "$200.00"]);
    expect.soft(printed("400")).toEqual(["$400.00", "$311.50", "$288.50"]);
  });
  it("draws no ground and no solid bar when nothing is counted", () => {
    const states = { "too-early": { expires: "2027-01-08" }, outside: { price: "320" }, "on-breakeven": { price: "311.50" } };
    for (const [state, change] of Object.entries(states)) {
      const { r } = ask(change);
      expect.soft(r.state).toBe(state);
      expect.soft(svg(r).querySelectorAll(".pb-ground, .pb-past"), state).toHaveLength(0);
    }
  });
  it("prints a report with no move as not shown, and a move of nothing as 0.0%", () => {
    const jpm = stockOf("JPM");
    const gap = { ...jpm, reports: jpm.reports.map((x, i) => (i === 2 ? { ...x, move: null } : x)) };
    const { r } = ask({}, gap);
    expect.soft(svg(r).textContent).toContain("not shown");
    expect.soft(chartLabel(r)).toContain("14 Apr 2026, move not shown.");
    expect.soft(svg(ask({}, stockOf("DAL")).r).textContent).toContain("0.0%");
    expect.soft(chartLabel(ask({}, stockOf("DAL")).r)).toContain("9 Oct 2026, no change.");
  });
  it("tells a reader who does not see it every report, its move and what it is past", () => {
    expect(chartLabel(ask().r)).toBe(
      "JPM after its last 4 reports. Breakevens: $288.50 and $311.50. Price today: $300.00. 13 Oct 2026, fell 0.9%. 14 Jul 2026, rose 2.5%. 14 Apr 2026, fell 0.8%. 13 Jan 2026, fell 4.2%, past your lower breakeven.",
    );
  });
  it("holds no NaN at a price of a cent or a million", () => {
    for (const change of [{ price: "0.02", k1: "0.02", k2: "0.02", net: "0.01" }, { price: "1000000", k1: "900000", k2: "1000000", net: "50" }]) expect.soft(chartSvg(ask(change).r, "phone")).not.toMatch(/NaN|Infinity/);
  });
});

describe("the figure", () => {
  const { trade, r } = ask();
  const figure = (opts) => parse(figureHtml(r, { trade, today: TODAY, asOf: TODAY, ...opts }));
  it("holds the trade, the count, what past means, the line under it, the date and the credit", () => {
    const f = figure().querySelector("figure");
    expect.soft(f.querySelector(".pb-lead-line b").textContent).toBe(String(r.count));
    expect.soft(f.textContent).toContain("Past either one, this trade loses at expiration.");
    expect.soft(f.textContent).toContain(UNDER_LINE);
    expect.soft(f.textContent).toContain("As of 25 Dec 2026");
    expect.soft(f.querySelector('a[href="https://www.tiingo.com"]').textContent).toBe("Market Data from Tiingo.com");
    expect.soft(f.textContent).toContain("twiceover.io");
  });
  it("says it is made up only on the example, and hides its link where there is no script", () => {
    expect.soft(figure().textContent).not.toContain("Made-up");
    expect.soft(figure({ mark: MADE_UP.example }).querySelector(".pb-trade").textContent).toMatch(/^Made-up example\. JPM at/);
    expect.soft(figure({ script: false }).querySelector("[data-change]").hidden).toBe(true);
    expect.soft(figure().querySelector("[data-change]").hidden).toBe(false);
  });
  it("of a stock just picked shows its moves, no price, no ground and no line under it", () => {
    const f = parse(figureHtml(countPastMoves({ stock: stockOf("BLK"), today: TODAY }), { today: TODAY, asOf: TODAY }));
    expect.soft(f.querySelector(".pb-trade").textContent).toBe("BlackRock (BLK). Type your numbers");
    expect.soft(f.querySelector(".pb-lead-line").textContent).toBe("How BLK moved after its last 4 reports.");
    expect.soft(f.querySelectorAll(".pb-in")).toHaveLength(8);
    expect.soft(f.querySelectorAll(".pb-ground, .pb-be, .pb-under")).toHaveLength(0);
    expect.soft(f.textContent).not.toContain("$");
  });
  it("escapes a company's name", () => {
    const f = parse(figureHtml(countPastMoves({ stock: { ...stockOf("JPM"), company: '<img src=x> & "Co"' }, today: TODAY }), { today: TODAY, asOf: TODAY }));
    expect.soft(f.querySelector("img")).toBeNull();
    expect.soft(f.querySelector(".pb-trade").textContent).toContain('<img src=x> & "Co" (JPM)');
  });
});

import { describe, expect, it } from "vitest";
import { EXAMPLES, runStraddle, sliderBounds } from "./straddle.mjs";
import { answerHtml, chartLabel, chartSvg, chartSvgNarrow, impliedPercent, money, percent, resultHtml, sayText, sliderText, straddleNote } from "./straddle-view.mjs";

const opening = runStraddle(100, 9);

describe("the straddle page's words", () => {
  it("formats cents as dollars and tenths as a percent", () => {
    expect.soft(money(9100)).toBe("$91.00");
    expect.soft(money(1)).toBe("$0.01");
    expect.soft(money(12345678)).toBe("$123,456.78");
    expect.soft(percent(90)).toBe("9.0%");
    expect.soft(percent(46)).toBe("4.6%");
    expect.soft(percent(2)).toBe("0.2%");
  });

  it("prints the three answers for the opening example", () => {
    expect(answerHtml(opening)).toBe(
      "<div><b>9.0%</b><span>implied move, up or down</span></div>" +
        "<div><b style=\"--n:6.5\">$91.00 to $109.00</b><span>the range it draws</span></div>" +
        "<div><b style=\"--n:4.5\">$9.00</b><span>what the straddle costs per share</span></div>",
    );
  });

  it("says the move and the two breakevens in one plain sentence", () => {
    expect(sayText(opening)).toBe(
      "The straddle costs $9.00 for a $100.00 stock, so the market is pricing a move of about 9.0%. The stock has to end below $91.00 or above $109.00 for the straddle to make money.",
    );
  });

  it("says what the straddle costs for one contract under the straddle box", () => {
    expect.soft(straddleNote(opening)).toBe("The call's price plus the put's price, at the same strike and expiration. A $9.00 straddle costs $900 for one contract.");
    expect.soft(straddleNote(runStraddle(40, 4.4))).toBe("The call's price plus the put's price, at the same strike and expiration. A $4.40 straddle costs $440 for one contract.");
  });

  it("says the result at the slider's price: a gain, a loss or an exact breakeven, in words as well as colour", () => {
    expect.soft(resultHtml(opening, 10000)).toBe('Stock ends at $100.00: <span class="neg">loss $9.00 a share, $900 a contract</span>.');
    expect.soft(resultHtml(opening, 11500)).toBe('Stock ends at $115.00: <span class="pos">gain $6.00 a share, $600 a contract</span>.');
    expect.soft(resultHtml(opening, 9100)).toBe('Stock ends at $91.00: <span>$0.00 (breakeven)</span>.');
  });

  it("gives the slider's reading and its attributes in dollars", () => {
    const b = sliderBounds(opening);
    expect.soft(sliderText(opening, 10000)).toEqual({ min: "82.00", max: "118.00", step: "0.5", value: "100.00", valuetext: "$100.00" });
    expect.soft(b.stepC).toBe(50);
    expect.soft(sliderText(runStraddle(40, 4.4), 4000).step).toBe("0.25");
  });
});

// Each drawing, with the left and right edge of its plot and the height of its box.
const DRAWINGS = [
  ["wide", chartSvg, 50, 610, 250],
  ["narrow", chartSvgNarrow, 12, 308, 224],
];

describe("the straddle chart", () => {
  const num = (svg, re) => svg.match(re).slice(1).map(Number);
  const svg = chartSvg(opening, 10000);

  it("shades the implied-move band between the breakevens and draws the zero line, the V and the two dashed breakevens", () => {
    expect.soft(svg).toContain('class="sd-band"');
    expect.soft(svg).toContain('class="sd-zero"');
    expect.soft(svg).toMatch(/<polyline class="l2"[^>]* points="[\d. ,-]+"/);
    expect.soft(svg.match(/class="gd"/g)).toHaveLength(2);
  });

  it("labels the two breakevens, the strike and the most the straddle can lose", () => {
    expect.soft(svg).toContain(">$91.00<");
    expect.soft(svg).toContain(">$109.00<");
    expect.soft(svg).toContain(">strike $100.00<");
    expect.soft(svg).toContain(">most you can lose: $9.00 a share<");
  });

  it("puts the handle at the ending price, on the V", () => {
    // the strike is the bottom of the V: the handle sits on the loss line (y = 20 + 180 = 200)
    const [cx, cy] = num(svg, /<circle class="sd-hd" cx="([\d.]+)" cy="([\d.]+)"/);
    expect.soft(cx).toBe(330);
    expect.soft(cy).toBe(200);
    // at a breakeven the handle sits on the zero line
    const atLow = chartSvg(opening, opening.lowC);
    const [, cyLow] = num(atLow, /<circle class="sd-hd" cx="([\d.]+)" cy="([\d.]+)"/);
    const [, y0] = num(atLow, /<line class="sd-zero" x1="50" x2="610" y1="([\d.]+)" y2="([\d.]+)"/);
    expect.soft(cyLow).toBe(y0);
  });

  it.each(DRAWINGS)("keeps the whole drawing inside the %s plot for every example at both ends of the slider", (_, draw, left, right, height) => {
    for (const e of EXAMPLES) {
      const r = runStraddle(e.stock, e.straddle);
      const b = sliderBounds(r);
      for (const end of [b.minC, r.stockC, b.maxC]) {
        const s = draw(r, end);
        const all = (re) => [...s.matchAll(re)].map((m) => Number(m[1]));
        const band = s.match(/<rect class="sd-band" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/).slice(1).map(Number);
        const points = s.match(/points="([^"]+)"/)[1].split(/[ ,]/).map(Number);
        const xs = [...all(/ (?:x|cx|x1|x2)="([\d.-]+)"/g), band[0] + band[1], ...points.filter((_, i) => i % 2 === 0)];
        const ys = [...all(/ (?:y|cy|y1|y2)="([\d.-]+)"/g), ...points.filter((_, i) => i % 2 === 1)];
        expect.soft(xs.length, "every drawn x is checked").toBe(17);
        for (const y of ys) {
          expect.soft(y, `${JSON.stringify(e)} at ${end}`).toBeGreaterThanOrEqual(0);
          expect.soft(y, `${JSON.stringify(e)} at ${end}`).toBeLessThanOrEqual(height);
        }
        for (const x of xs) {
          expect.soft(x, `${JSON.stringify(e)} at ${end}`).toBeGreaterThanOrEqual(left);
          expect.soft(x, `${JSON.stringify(e)} at ${end}`).toBeLessThanOrEqual(right);
        }
      }
    }
  });

  it("describes the chart for a screen reader with the band's two prices", () => {
    expect(chartLabel(opening)).toBe(
      "Profit or loss of the straddle on its last day at each stock price. The shaded band runs from $91.00 to $109.00, the implied move.",
    );
  });
});

describe("the figures at the edges of what a reader can type (#4368)", () => {
  it("prints separators in every line, and the per-contract amount whole (stock $100,000, straddle $4,500)", () => {
    const big = runStraddle(100000, 4500);
    expect.soft(answerHtml(big)).toContain(">$95,500.00 to $104,500.00</b>");
    expect.soft(sayText(big)).toContain("The straddle costs $4,500.00 for a $100,000.00 stock");
    expect.soft(straddleNote(big)).toContain("A $4,500.00 straddle costs $450,000 for one contract.");
    expect.soft(resultHtml(big, 10000000)).toContain("loss $4,500.00 a share, $450,000 a contract");
    expect.soft(straddleNote(runStraddle(250, 14.35))).toContain("costs $1,435 for one contract.");
  });

  it("says 'under 0.1%' in the tile and the sentence, without 'about' (stock $100, straddle $0.04)", () => {
    const tiny = runStraddle(100, 0.04);
    expect.soft(answerHtml(tiny)).toContain("<b>under 0.1%</b>");
    expect.soft(sayText(tiny)).toContain("pricing a move of under 0.1%.");
    expect.soft(sayText(tiny)).not.toContain("about");
    expect.soft(sayText(opening)).toContain("pricing a move of about 9.0%.");
  });

  it("decides 'under 0.1%' on the cents: 0.04% and 0.099% are under, exactly 0.1% is not, a true zero stays 0.0%", () => {
    expect.soft(impliedPercent({ straddleC: 4, stockC: 10000, impliedTenths: 0 })).toBe("under 0.1%");
    expect.soft(impliedPercent({ straddleC: 1, stockC: 1010, impliedTenths: 1 })).toBe("under 0.1%");
    expect.soft(impliedPercent({ straddleC: 10, stockC: 10000, impliedTenths: 1 })).toBe("0.1%");
    expect.soft(impliedPercent({ straddleC: 0, stockC: 10000, impliedTenths: 0 })).toBe("0.0%");
  });

  it("tells the style sheet how wide each dollar figure's longest word is, in digits, so only that figure shrinks", () => {
    const widths = (stock, straddle) => [...answerHtml(runStraddle(stock, straddle)).matchAll(/--n:([\d.]+)/g)].map((m) => Number(m[1]));
    expect.soft(widths(100, 9)).toEqual([6.5, 4.5]);
    expect.soft(widths(100000, 4500)).toEqual([10, 8]);
  });
});

describe("the straddle chart for a phone (blog-handoff.md section 10)", () => {
  const svg = chartSvgNarrow(opening, 10000);

  it("labels the breakevens and the strike, and leaves the figure off 'most you can lose'", () => {
    for (const t of ["$91.00", "$109.00", "strike $100.00", "break even", "most you can lose"]) expect.soft(svg).toContain(`>${t}<`);
    expect.soft(svg).not.toContain("a share");
  });

  it("gives every label a halo, and puts the handle on the loss line at the strike", () => {
    expect.soft(svg.match(/<text /g)).toHaveLength(5);
    expect.soft(svg.match(/class="ax sd-halo/g)).toHaveLength(5);
    expect.soft(svg).toContain('<circle class="sd-hd" cx="160" cy="170" r="8"/>');
  });
});

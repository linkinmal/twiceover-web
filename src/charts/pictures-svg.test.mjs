/**
 * The product pictures above the fold (site-prelaunch v2.54, stock-analyst-platform#4498). What would
 * regress here: the picture disagreeing with the EXMP figures the rest of the page draws.
 */
import { describe, expect, it } from "vitest";
import { largeTradesSummary, largeTradesSvg } from "./pictures-svg.mjs";
import { EXMP_BAND_CARDS, EXMP_LARGE_TRADES } from "./exmp-fixture.mjs";

describe("the Large options trades card", () => {
  it("sums its five sessions to the flow card's $38M and computes the shares from them", () => {
    const s = largeTradesSummary();
    expect.soft(s.total).toBe("$38.0M");
    expect.soft(EXMP_BAND_CARDS.flow[0].row[1]).toBe("at least $38M");
    const calls = EXMP_LARGE_TRADES.reduce((a, x) => a + x.calls, 0);
    expect.soft(s.callsPct).toBe(Math.round((calls / 38) * 100));
    expect.soft(s.callsPct + s.putsPct).toBe(100);
  });

  it("labels every bar with its figure, sizes it by the square root of its premium, and has no direction word", () => {
    const svg = largeTradesSvg(300);
    for (const x of EXMP_LARGE_TRADES) {
      expect.soft(svg).toContain(`>$${x.calls.toFixed(1)}M<`);
      expect.soft(svg).toContain(`>$${x.puts.toFixed(1)}M<`);
    }
    const heights = [...svg.matchAll(/class="pic-trades__calls"[^>]*height="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect.soft(heights[3]).toBeCloseTo(40, 1); // Aug 28, the largest
    expect.soft(heights[0] / heights[3]).toBeCloseTo(Math.sqrt(4.1 / 7.8), 2);
    expect.soft(svg).not.toMatch(/bullish|bearish|buy|sell/i);
  });

  it("keeps a bar's figure clear of its neighbour's at the narrow width", () => {
    const svg = largeTradesSvg(174);
    const xs = [...svg.matchAll(/class="pic-trades__calls" x="([\d.]+)"/g)].map((m) => Number(m[1]));
    const step = xs[1] - xs[0];
    // A "$7.8M" figure at 9.5px mono is about 28.5px wide.
    expect.soft(step).toBeGreaterThan(31);
  });
});

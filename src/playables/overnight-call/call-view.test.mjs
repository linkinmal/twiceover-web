import { describe, expect, it } from "vitest";
import { DEFAULTS, runOvernight } from "./overnight-call.mjs";
import { nightHtml, sentenceHtml, waterfallSvg } from "./call-view.mjs";

const text = (html) => html.replace(/<[^>]+>/g, "");
const labels = (svg) => [...svg.matchAll(/<text class="wt"[^>]*>([^<]*)</g)].map((m) => m[1]);

describe("the overnight call's money, with separators from $1,000 (#4368)", () => {
  const big = runOvernight({ ...DEFAULTS, stock: 100000, strike: 100000 });

  it("prints the premium at two decimals and the contract whole in the answer sentence", () => {
    expect(text(sentenceHtml(big))).toMatch(/^Worth \$\d,\d{3}\.\d{2} before and \$\d,\d{3}\.\d{2} the next morning\. That is [+\u2212]\$\d{2,3},\d{3} on one contract of 100 shares\.$/);
  });
  it("prints every waterfall label of $1,000 and more with its separator", () => {
    const all = labels(waterfallSvg(big, 600));
    expect.soft(all).toHaveLength(5);
    for (const l of all) expect.soft(l).toMatch(/^[+\u2212]?\$\d{1,3}(,\d{3})*\.\d{2}$/);
    expect.soft(all.filter((l) => l.includes(",")).length).toBeGreaterThanOrEqual(4);
  });
  it("names the strike and the stock as prices: bare when whole, two decimals otherwise", () => {
    expect.soft(nightHtml(big)).toContain("a $100,000 strike");
    expect.soft(nightHtml(big)).toContain("on a $100,000 stock");
    expect.soft(nightHtml(runOvernight({ ...DEFAULTS, strike: 104.5 }))).toContain("a $104.50 strike");
  });
  it("leaves the opening night's figures as they were", () => {
    expect(labels(waterfallSvg(runOvernight(DEFAULTS), 600))).toEqual(["$2.46", "+$1.67", "\u2212$2.00", "\u2212$0.19", "$1.94"]);
  });
});

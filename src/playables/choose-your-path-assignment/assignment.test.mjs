// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { endingIds, mapSectionHtml, pick, initial, stepHtml, validateTree } from "../_kit/branching-step.mjs";
import { SAMPLE, TREE, buildTree, closeOrTakeText, figureCents, figures, keepOrGoText, validateScenario } from "./assignment.mjs";

// Every expectation here is worked by hand from definition.md, never read back from the module.
const at = (path) => path.reduce((s, i) => pick(TREE, s, i), initial(TREE));
const WJ = /\u2060/g;
const shown = (path) => {
  const d = document.createElement("div");
  d.innerHTML = stepHtml(TREE, at(path)).replace(WJ, "");
  return d;
};
const tiles = (path) => [...shown(path).querySelectorAll(".br-score div")].map((t) => [t.querySelector("b").textContent, t.querySelector("b").className, t.querySelector("span").textContent]);

/** Every word of the tree, as the map, steps and endings print it. */
function allText(tree) {
  const parts = [];
  for (const n of Object.values(tree.nodes)) {
    parts.push(n.sit, n.q, n.given ?? "", n.happened ?? "");
    for (const c of n.choices ?? []) parts.push(c.label, c.sub);
    for (const t of n.tiles ?? []) parts.push(t.figure, t.label);
  }
  return parts.join(" ");
}

describe("the sample's thirteen figures (definition.md, The figures)", () => {
  it("match the hand-worked cents", () => {
    expect(figureCents(SAMPLE)).toEqual({
      itm: 200, premTotal: 12000, strikeTotal: 500000, cost: 4880, costTotal: 488000, openValue: 480000,
      openResult: -8000, closeOutTotal: 20500, closeOutExtra: 500, closeOutResult: -8500, callTotal: 6000, cost2: 4820, calledResult: 38000, callOpenResult: -2000,
    });
  });

  it("are the handoff's signed sample: $48.80, −$80, −$85, $48.20, +$380", () => {
    const f = figures(SAMPLE);
    expect.soft([f.cost, f.openResult, f.closeOutResult, f.cost2, f.calledResult]).toEqual([48.8, -80, -85, 48.2, 380]);
  });

  it("carry no float drift on prices that are not exact in binary", () => {
    const s = { K: 10.1, P: 0.29, C: 9.07, O: 9.15, B: 1.15, CK: 10.3, CP: 0.07, N: 300 };
    expect(figureCents(s)).toEqual({
      itm: 103, premTotal: 8700, strikeTotal: 303000, cost: 981, costTotal: 294300, openValue: 274500,
      openResult: -19800, closeOutTotal: 34500, closeOutExtra: 3600, closeOutResult: -25800, callTotal: 2100, cost2: 974, calledResult: 16800, callOpenResult: -17700,
    });
  });

  it("allow a result of exactly zero and a close-out at exactly the in-the-money amount", () => {
    const s = { K: 50, P: 2, C: 48, O: 48, B: 2, CK: 52, CP: 0.5, N: 100 };
    const f = figureCents(s);
    expect.soft(f.openResult).toBe(0);
    expect.soft(f.closeOutExtra).toBe(0);
    expect.soft(f.closeOutResult).toBe(0);
    expect.soft(buildTree(s).nodes.gone.tiles[0].figure).toBe("+$0");
  });
});

describe("refused scenarios (definition.md, A scenario is refused)", () => {
  const ok = { ...SAMPLE };
  const cases = [
    [{ C: 50 }, "in the money"], [{ C: 51 }, "in the money"], [{ B: 1.99 }, "at least what it is in the money"],
    [{ P: 50 }, "premium must be below"], [{ CK: 48 }, "above Monday"], [{ CK: 47 }, "above Monday"],
    [{ N: 150 }, "multiple of 100"], [{ N: 0 }, "multiple of 100"], [{ N: 100.5 }, "multiple of 100"],
    [{ K: 50.001 }, "two decimals"], [{ P: 0 }, "above 0"], [{ C: -48 }, "above 0"], [{ O: NaN }, "above 0"],
    [{ B: Infinity }, "above 0"], [{ CK: "52" }, "above 0"],
    [{ CP: 48.8 }, "below the cost a share"], [{ CP: 49 }, "below the cost a share"],
  ];
  it.each(cases)("refuses %o", (change, why) => {
    const s = { ...ok, ...change };
    expect(validateScenario(s).join(" ")).toContain(why);
    expect(() => figureCents(s)).toThrow(/refused scenario/);
  });
  it("accepts a call premium one cent under the cost a share", () => expect(validateScenario({ ...ok, CP: 48.79 })).toEqual([]));
  it("accepts the sample", () => expect(validateScenario(SAMPLE)).toEqual([]));
});

describe("the tree", () => {
  it("keeps the kit part's limits: two steps, four endings, two or three choices", () => {
    expect.soft(validateTree(TREE)).toEqual([]);
    expect.soft(endingIds(TREE)).toHaveLength(4);
    expect.soft(Object.values(TREE.nodes).filter((n) => n.kind === "step").map((n) => n.choices.length)).toEqual([2, 3]);
  });

  it("prints step 1 with no What happened line, the in-the-money amount and the premium", () => {
    const d = shown([]);
    expect.soft(d.querySelector(".br-happ")).toBeNull();
    expect.soft(d.querySelector("h2").textContent).toBe("Your put expires at today's close, $2.00 in the money. Which path next?");
    expect.soft(d.querySelector(".br-given").textContent).toBe("You sold 1 put on Sample Co. with a $50.00 strike, for $1.20 a share, $120 in all. Sample Co. is at $48.00 going into the close.");
    expect.soft([...d.querySelectorAll(".br-choice b")].map((b) => b.textContent)).toEqual(["Leave it open", "Close it out"]);
    expect.soft(d.querySelectorAll(".br-choice span")[1].textContent).toBe("Pay $2.05 a share, $205 in all, to end it before the close.");
  });

  it("prints Monday with the assignment, $5,000 paid, $48.80 a share and −$80", () => {
    const d = shown([0]);
    expect.soft(d.querySelector(".br-happ").textContent).toContain("you pay $50.00 a share for 100 shares, $5,000 in all. The $120 premium stays yours, so the shares cost you $48.80 each.");
    expect.soft(d.querySelector(".br-given").textContent).toBe("Sample Co. opens at $48.00, where it closed. The shares are worth $4,800 against $4,880 paid after the premium: −$80.");
    expect.soft(d.querySelectorAll(".br-choice")).toHaveLength(3);
  });

  it("binds the sign to the $ inside sentences, and never inside a tile", () => {
    expect.soft(TREE.nodes.monday.given).toContain("\u2212\u2060$80.");
    expect.soft(TREE.nodes.call.happened).toContain("+\u2060$380,");
    for (const n of Object.values(TREE.nodes)) for (const t of n.tiles ?? []) expect.soft(t.figure).not.toContain("\u2060");
  });

  it("prints each ending's tiles, coloured only where a figure is a gain or a loss", () => {
    expect.soft(tiles([1])).toEqual([["−$85", "neg", "result on the put"], ["0", "", "shares held"]]);
    expect.soft(tiles([0, 0])).toEqual([["$48.80", "", "your cost a share, after the premium"], ["−$80", "neg", "worth at $48.00, against your cost"], ["100", "", "shares held"]]);
    expect.soft(tiles([0, 1])).toEqual([["−$80", "neg", "result"], ["0", "", "shares held"]]);
    expect.soft(tiles([0, 2])).toEqual([["$48.20", "", "your cost a share, after both premiums"], ["\u2212$20", "neg", "worth at $48.00, against your cost"], ["+$380", "pos", "result if called away at $52.00"]]);
  });

  it("splits the close-out price into the $2.00 in the money and the other $5", () => {
    expect(shown([1]).querySelector(".br-happ").textContent).toContain("Of the $2.05, $2.00 is how far the put was in the money and $0.05 is the rest of its price.");
  });

  it("states the call's if: called away above $52.00 for +$380, otherwise the shares and the $60 stay", () => {
    const t = shown([0, 2]).querySelector(".br-happ").textContent;
    expect.soft(t).toContain("brings in $0.60 a share, $60. Your cost drops to $48.20 a share.");
    expect.soft(t).toContain("ends above $52.00 when the call expires, the shares are called away at $52.00 and the result is +$380, however far above $52.00 it goes: while the call is open, that is the most the shares can bring.");
  });

  it("says the stock opened where it closed only when it did", () => {
    expect.soft(buildTree({ ...SAMPLE, O: 47.5 }).nodes.monday.given).toMatch(/^Sample Co\. opens at \$47\.50\. The shares/);
    expect.soft(TREE.nodes.monday.given).toContain("opens at $48.00, where it closed.");
  });

  it("writes thousands commas on large prices and totals", () => {
    const s = { K: 1250, P: 12.35, C: 1200, O: 1190.5, B: 50.5, CK: 1300, CP: 8.25, N: 200 };
    const t = buildTree(s);
    expect.soft(t.nodes.monday.given.replace(WJ, "")).toBe("Sample Co. opens at $1,190.50. The shares are worth $238,100 against $247,530 paid after the premium: −$9,430.");
    expect.soft(t.nodes.closed.tiles[0].figure).toBe("−$7,630");
    expect.soft(t.nodes.call.tiles[2].figure).toBe("+$14,120");
    expect.soft(t.nodes.call.tiles[1].figure).toBe("\u2212$7,780");
  });

  it("carries none of the banned words, and no step names a path to take", () => {
    const text = `${allText(TREE)} ${keepOrGoText()} ${closeOrTakeText()}`.toLowerCase();
    for (const re of [/\bbuy\b/, /\bsell\b/, /\brecommend/, /\bsuitab/, /\badvi[cs]e/, /\byou should\b/, /\bbest\b/, /\bbetter\b/]) expect.soft(text, String(re)).not.toMatch(re);
  });

  it("prints every ending's words in the map, so script off shows them all", () => {
    const d = document.createElement("div");
    d.innerHTML = mapSectionHtml(TREE).replace(WJ, "");
    for (const id of endingIds(TREE)) {
      expect.soft(d.textContent).toContain(TREE.nodes[id].q);
      expect.soft(d.textContent).toContain(TREE.nodes[id].sit.replace(WJ, ""));
    }
    expect.soft(d.textContent).toContain("Closed the put out before the close: no shares, −$85.");
  });

  it("sets closing out against taking the shares, and says why the gap is $5 only when Monday opens unchanged", () => {
    expect.soft(closeOrTakeText().replace(WJ, "")).toBe("Closing out came to −$85. Taking the shares and exiting at an unchanged open came to −$80. The $5 between them is what the put cost above how far it was in the money. Taking the shares also carries them over the weekend, and Monday's open can be anywhere.");
    expect.soft(closeOrTakeText({ ...SAMPLE, O: 47.4 }).replace(WJ, "")).toBe("Closing out came to −$85. Taking the shares and exiting at a $47.40 open came to −$140. Taking the shares also carries them over the weekend, and Monday's open can be anywhere.");
  });

  it("states the lesson's keep-or-go line from the figures", () => {
    expect(keepOrGoText().replace(WJ, "")).toBe("Keeping the shares and exiting both show −$80 at $48.00. Exiting fixes it. Keeping leaves it moving with the stock.");
  });
});

/**
 * Choose your path: assignment (a game; definition.md beside this file). One sample scenario, a put sold and in the
 * money on expiry day, worked into the figures and the tree of steps and endings the kit's branching step plays
 * (_kit/branching-step.mjs). Every figure is computed here from the scenario, in whole cents, never typed into the text.
 * Pure: no DOM, no clock, no chance. The build prints the tree and the block script plays the same one.
 */
import { money, price, signedMoney, toneOf } from "../_kit/branching-step.mjs";
import { groupThousands } from "../_kit/money.mjs";

/** The sample of blog-handoff-playables.md section 3. Not a quote: the page says so. */
export const SAMPLE = Object.freeze({ K: 50, P: 1.2, C: 48, O: 48, B: 2.05, CK: 52, CP: 0.6, N: 100 });

const PRICES = ["K", "P", "C", "O", "B", "CK", "CP"];

/** A signed figure inside a sentence: a word joiner (U+2060) after the sign keeps "−$80" from breaking across lines. */
const inline = (n) => signedMoney(n).replace(/^([+\u2212])/, "$1\u2060");

/** A price in whole cents, or null when it is not a finite number above 0 with at most two decimals. */
function centsOf(x) {
  if (typeof x !== "number" || !Number.isFinite(x) || x <= 0) return null;
  const c = Math.round(x * 100);
  return Math.abs(c - x * 100) < 1e-6 ? c : null;
}

/** Every reason a scenario is refused (definition.md, "A scenario is refused"); empty when it is sound. */
export function validateScenario(s) {
  const errors = [];
  const c = {};
  for (const k of PRICES) {
    c[k] = centsOf(s?.[k]);
    if (c[k] === null) errors.push(`${k} must be a price above 0 with at most two decimals`);
  }
  if (!(Number.isInteger(s?.N) && s.N >= 100 && s.N % 100 === 0)) errors.push("N must be a whole multiple of 100, at least 100");
  if (errors.length) return errors;
  if (!(c.C < c.K)) errors.push("the put must be in the money at the close (C below K)");
  if (!(c.B >= c.K - c.C)) errors.push("closing the put out costs at least what it is in the money (B at least K − C)");
  if (!(c.P < c.K)) errors.push("the premium must be below the strike (P below K)");
  if (!(c.CK > c.O)) errors.push("the call's strike must be above Monday's price (CK above O)");
  if (!(c.CP < c.K - c.P)) errors.push("the call's premium must be below the cost a share (CP below K − P)");
  return errors;
}

/**
 * The fourteen figures of definition.md, in signed whole cents (per-share figures per share, totals as totals).
 * Throws on a refused scenario, so a bad one cannot reach a page.
 */
export function figureCents(s) {
  const errors = validateScenario(s);
  if (errors.length) throw new Error(`refused scenario: ${errors.join("; ")}`);
  const [K, P, C, O, B, CK, CP] = PRICES.map((k) => centsOf(s[k]));
  const N = s.N;
  const cost = K - P;
  const cost2 = K - P - CP;
  return {
    itm: K - C, // 1
    premTotal: P * N, // 2
    strikeTotal: K * N, // 3
    cost, // 4
    costTotal: cost * N, // 5
    openValue: O * N, // 6
    openResult: (O - cost) * N, // 7
    closeOutTotal: B * N, // 8
    closeOutExtra: (B - (K - C)) * N, // 9
    closeOutResult: (P - B) * N, // 10
    callTotal: CP * N, // 11
    cost2, // 12
    calledResult: (CK - cost2) * N, // 13
    callOpenResult: (O - cost2) * N, // 14
  };
}

/** The same figures in dollars (cents / 100), for the kit's money printers. */
export function figures(s) {
  return Object.fromEntries(Object.entries(figureCents(s)).map(([k, v]) => [k, v / 100]));
}

/** The tree the kit's branching step plays: two steps, four endings (definition.md, "The paths"). */
export function buildTree(s = SAMPLE) {
  const f = figures(s);
  const N = groupThousands(s.N);
  const [K, P, C, O, B, CK, CP] = PRICES.map((k) => price(s[k]));
  const itm = price(f.itm);
  const cost = price(f.cost);
  const cost2 = price(f.cost2);
  return {
    start: "friday",
    nodes: {
      friday: {
        kind: "step",
        sit: `Friday, expiry day: the put is ${itm} in the money at the close.`,
        q: `Your put expires at today's close, ${itm} in the money. Which path next?`,
        given: `You sold 1 put on Sample Co. with a ${K} strike, for ${P} a share, ${money(f.premTotal)} in all. Sample Co. is at ${C} going into the close.`,
        choices: [
          { label: "Leave it open", sub: "The put runs to the close.", to: "monday" },
          { label: "Close it out", sub: `Pay ${B} a share, ${money(f.closeOutTotal)} in all, to end it before the close.`, to: "closed" },
        ],
      },
      monday: {
        kind: "step",
        sit: `Monday: ${N} shares at a cost of ${cost} each.`,
        happened: `The put ends ${itm} in the money, so it is used. You are assigned: you pay ${K} a share for ${N} shares, ${money(f.strikeTotal)} in all. The ${money(f.premTotal)} premium stays yours, so the shares cost you ${cost} each.`,
        q: `Monday morning: ${N} shares of Sample Co. are in your account. Which path next?`,
        given: `Sample Co. opens at ${O}${s.O === s.C ? ", where it closed" : ""}. The shares are worth ${money(f.openValue)} against ${money(f.costTotal)} paid after the premium: ${inline(f.openResult)}.`,
        choices: [
          { label: "Keep the shares", sub: `Hold all ${N} in the account.`, to: "kept" },
          { label: "Exit at the open", sub: `All ${N} go at ${O}.`, to: "gone" },
          { label: "Write a call on them", sub: `Take a premium for agreeing to part with them at ${CK}.`, to: "call" },
        ],
      },
      closed: {
        kind: "end",
        sit: `Closed the put out before the close: no shares, ${inline(f.closeOutResult)}.`,
        happened: `You pay ${B} a share, ${money(f.closeOutTotal)}, to close the put. Of the ${B}, ${itm} is how far the put was in the money and ${price(f.closeOutExtra / s.N)} is the rest of its price. The ${money(f.premTotal)} premium covers part of the ${money(f.closeOutTotal)}.`,
        q: "No shares. The put is closed.",
        tiles: [
          { figure: signedMoney(f.closeOutResult), label: "result on the put", tone: toneOf(f.closeOutResult) },
          { figure: "0", label: "shares held" },
        ],
      },
      kept: {
        kind: "end",
        sit: `Kept ${N} shares at a cost of ${cost}: ${inline(f.openResult)} at ${O}.`,
        happened: "You keep the shares. From here their value moves with Sample Co., up or down.",
        q: `You hold ${N} shares.`,
        tiles: [
          { figure: cost, label: "your cost a share, after the premium" },
          { figure: signedMoney(f.openResult), label: `worth at ${O}, against your cost`, tone: toneOf(f.openResult) },
          { figure: N, label: "shares held" },
        ],
      },
      gone: {
        kind: "end",
        sit: `Exited at ${O}: ${inline(f.openResult)}, no shares.`,
        happened: `The shares go at ${O}, ${money(f.openValue)} in all. You paid ${money(f.strikeTotal)} for them and kept the ${money(f.premTotal)} premium. The result is ${inline(f.openResult)}.`,
        q: "You hold no shares.",
        tiles: [
          { figure: signedMoney(f.openResult), label: "result", tone: toneOf(f.openResult) },
          { figure: "0", label: "shares held" },
        ],
      },
      call: {
        kind: "end",
        sit: `Kept ${N} shares and wrote a ${CK} call: cost ${cost2}, ${inline(f.callOpenResult)} at ${O}, ${inline(f.calledResult)} if called away.`,
        happened: `A ${CK} call, one week out, brings in ${CP} a share, ${money(f.callTotal)}. Your cost drops to ${cost2} a share. If Sample Co. ends above ${CK} when the call expires, the shares are called away at ${CK} and the result is ${inline(f.calledResult)}, however far above ${CK} it goes: while the call is open, that is the most the shares can bring. Otherwise the shares stay with you, and so does the ${money(f.callTotal)}.`,
        q: `You hold ${N} shares with a ${CK} call written on them.`,
        tiles: [
          { figure: cost2, label: "your cost a share, after both premiums" },
          { figure: signedMoney(f.callOpenResult), label: `worth at ${O}, against your cost`, tone: toneOf(f.callOpenResult) },
          { figure: signedMoney(f.calledResult), label: `result if called away at ${CK}`, tone: toneOf(f.calledResult) },
        ],
      },
    },
  };
}

/** Lesson line 3: keeping and exiting show the same result at Monday's price. */
export function keepOrGoText(s = SAMPLE) {
  const f = figures(s);
  return `Keeping the shares and exiting both show ${inline(f.openResult)} at ${price(s.O)}. Exiting fixes it. Keeping leaves it moving with the stock.`;
}

/**
 * Lesson line 4: closing out against taking the shares and exiting at the open. When Monday opens where Friday closed,
 * the gap between the two is exactly the part of the close-out price above how far the put was in the money (fig. 9).
 */
export function closeOrTakeText(s = SAMPLE) {
  const f = figures(s);
  const gap = f.openResult - f.closeOutResult;
  const unchanged = s.O === s.C;
  const first = `Closing out came to ${inline(f.closeOutResult)}. Taking the shares and exiting at ${unchanged ? "an unchanged open" : `a ${price(s.O)} open`} came to ${inline(f.openResult)}.`;
  const why = unchanged && gap !== 0 ? ` The ${money(Math.abs(gap))} between them is what the put cost above how far it was in the money.` : "";
  return `${first}${why} Taking the shares also carries them over the weekend, and Monday's open can be anywhere.`;
}

export const TREE = buildTree(SAMPLE);

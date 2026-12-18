/**
 * wheel-view — the words and the waterfall of the "Wheel strategy calculator" (definition.md beside this file), as
 * functions of a `runWheel` result. The build calls them to print the opening state and the block script calls the
 * same ones on every input, so the served page and the live page are one set of sentences. Every figure comes from
 * wheel.mjs; the only text is fixed wording. The result line is the PM's, word for word (2026-12-15): no "income",
 * "yield" or "return", no annualized figure, the stock result always beside the premium.
 */
import { whyKey } from "./wheel.mjs";

const MINUS = "−";
const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Whole dollars a contract, unsigned: $600, $5,000. */
export const dollars = (d) => `$${group(Math.abs(d))}`;
/** Whole dollars a contract, signed: +$100, −$500, $0. */
export const signed = (d) => (d > 0 ? "+" : d < 0 ? MINUS : "") + dollars(d);
/** Dollars a share from cents: $1.00, $1,250.50. */
export const perShare = (c) => `$${group(Math.floor(c / 100))}.${String(c % 100).padStart(2, "0")}`;
/** The same, for markup: a word joiner (U+2060) keeps the sign and the amount on one line when the headline wraps. */
const signedHtml = (d) => signed(d).replace(/^([+\u2212])/, "$1\u2060");
const tone = (d) => (d > 0 ? "pos" : d < 0 ? "neg" : "");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The PM's result line, with the figures filled in. */
export function resultLine(r) {
  return `Premium collected: ${dollars(r.premium)} over ${plural(r.cycles, "cycle", "cycles")}. Stock result: ${signed(r.stock)}. Net: ${signed(r.net)}, on your inputs.`;
}

export function resultHtml(r) {
  return `Premium collected: <b>${dollars(r.premium)}</b> over ${plural(r.cycles, "cycle", "cycles")}. Stock result: <b class="${tone(r.stock)}">${signedHtml(r.stock)}</b>. Net: <b class="${tone(r.net)}">${signedHtml(r.net)}</b>, on your inputs.`;
}

export function headlineHtml(r) {
  return `Premium <b class="pos">${dollars(r.premium)}</b>. Stock <b class="${tone(r.stock)}">${signedHtml(r.stock)}</b>.`;
}

/** The whole path in words, under the chips, so no number has to be hunted for. */
export function pathHtml(r) {
  const i = r.inputs;
  const puts = `${plural(i.puts, "put", "puts")} with a ${perShare(i.putStrikeC)} strike ${i.puts === 1 ? "is" : "are"} sold for ${perShare(i.putPremiumC)} a share${i.puts === 1 ? "" : " each"}.`;
  if (r.path === "never") return `${puts} ${i.puts === 1 ? "It expires" : "Every one expires"} with the stock above the strike, so the shares are never bought.`;
  const last = i.puts === 1 ? "It is" : "The last one is";
  const calls = `${plural(i.calls, "call", "calls")} with a ${perShare(i.callStrikeC)} strike ${i.calls === 1 ? "is" : "are"} sold for ${perShare(i.callPremiumC)} a share${i.calls === 1 ? "" : " each"}.`;
  const assigned = `${puts} ${last} assigned: 100 shares at ${perShare(i.putStrikeC)}, ${dollars(i.putStrikeC)}. Then ${calls}`;
  if (r.path === "called") return `${assigned} ${i.calls === 1 ? "It is" : "The last one is"} exercised: the shares go at ${perShare(i.callStrikeC)}.`;
  return `${assigned} ${i.calls === 1 ? "It expires" : "Every one expires"}, and the shares are still held, now at ${perShare(i.stockEndC)}.`;
}

export function whyHtml(r) {
  const i = r.inputs;
  const move = dollars(r.stock);
  const text = {
    never: "No put was assigned, so the premium is the whole result.",
    "called-up": `The shares cost ${perShare(i.putStrikeC)} and went at ${perShare(i.callStrikeC)}, so the stock added ${move}.`,
    "called-flat": `The shares cost ${perShare(i.putStrikeC)} and went at ${perShare(i.callStrikeC)}, so the stock added nothing.`,
    "called-down": `The shares cost ${perShare(i.putStrikeC)} and went at ${perShare(i.callStrikeC)}, so the stock took ${move}.`,
    "holding-up": `The stock is above the ${perShare(i.putStrikeC)} paid, so it adds ${move} to the premium.`,
    "holding-flat": `The stock is back at the ${perShare(i.putStrikeC)} paid, so the net is the premium.`,
    "holding-fall-bigger": `The stock's fall, ${move}, is bigger than all the premium together, ${dollars(r.premium)}.`,
    "holding-fall-equal": `The stock's fall, ${move}, is exactly all the premium together.`,
    "holding-fall-covered": `The premium, ${dollars(r.premium)}, still covers the stock's fall of ${move}.`,
  }[whyKey(r)];
  return `<b>Why.</b> ${text}`;
}

export function cashHtml(r) {
  return `<b>Cash set aside.</b> ${dollars(r.cashPerPut)} while a put is open: the strike times 100 shares.`;
}

/** Path 3 only; "" elsewhere, so the line is empty and not shown. */
export function breakEvenHtml(r) {
  if (r.path !== "holding") return "";
  return r.breakEvenC === null
    ? "<b>Breakeven.</b> The premium adds up to the whole put strike or more, so the net does not fall below zero at any stock price."
    : `<b>Breakeven.</b> The net is zero if the stock ends at <b>${perShare(r.breakEvenC)}</b>: the put strike less all the premium, per share, often called the adjusted cost basis.`;
}

/**
 * Path 3 only, when the stock price now is above the call strike: a call at that strike would have been exercised,
 * so the page says so beside the figures instead of letting an uncapped gain stand unremarked. "" otherwise.
 */
export function callNoteHtml(r) {
  const i = r.inputs;
  if (r.path !== "holding" || i.stockEndC <= i.callStrikeC) return "";
  return `<b>Note.</b> At ${perShare(i.stockEndC)}, a ${perShare(i.callStrikeC)} call would be exercised at expiration, so the shares would go at ${perShare(i.callStrikeC)}. Pick Called away to see that.`;
}

/** The four bars as [name, from, to, kind]: Puts, Calls, Stock deltas, then the Net total. */
export function waterfallSteps(r) {
  return [
    ["Puts", 0, r.putPremium, "d"],
    ["Calls", r.putPremium, r.premium, "d"],
    ["Stock", r.premium, r.net, "d"],
    ["Net", 0, r.net, "tot"],
  ];
}

/** The waterfall (the overnight call's part, blog-handoff-playables.md §0): `W` is the drawing's width in its units. */
export function waterfallSvg(r, W = 600) {
  const steps = waterfallSteps(r);
  const H = 270;
  const b = 46;
  const t = 34;
  const pad = W < 520 ? 2 : 12;
  const cw = (W - pad * 2) / steps.length;
  const ends = steps.flatMap((z) => [z[1], z[2]]);
  const hi = Math.max(...ends) * 1.15 || 1;
  const lo = Math.min(0, ...ends);
  const y = (v) => H - b - ((v - lo) / (hi - lo)) * (H - b - t);
  const bars = steps
    .map(([n, a, z, k], i) => {
      const x0 = pad + i * cw + cw * 0.15;
      const w = cw * 0.7;
      const top = y(Math.max(a, z));
      const hh = Math.max(3, Math.abs(y(a) - y(z)));
      const d = z - a;
      const lab = signed(k === "tot" ? z : d);
      const cls = k === "tot" ? "wn1" : d >= 0 ? "wg" : "wl";
      return `<rect class="${cls}" x="${x0.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}"/><text class="wt" x="${(x0 + w / 2).toFixed(1)}" y="${(top - 9).toFixed(1)}">${lab}</text><text class="wn" x="${(x0 + w / 2).toFixed(1)}" y="${H - b + 24}">${n}</text>`;
    })
    .join("");
  return `<line class="gl" x1="${pad}" x2="${W - pad}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>${bars}`;
}

/** What a reader without the drawing gets: the four numbers the waterfall prints. */
export function waterfallLabel(r) {
  return `One contract: puts plus ${dollars(r.putPremium)}; calls plus ${dollars(r.callPremium)}; stock ${r.stock < 0 ? "minus" : "plus"} ${dollars(r.stock)}; net ${r.net < 0 ? "minus " : ""}${dollars(r.net)}.`;
}

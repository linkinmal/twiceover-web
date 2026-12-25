// Every word of twiceover.io/potato that a figure or a date can change, and the rules that pick it. Pure functions,
// no dependency. Lifted from the approved design, ai-team/design/assets/potato-page-4776-2026-12-25 in
// stock-analyst-platform: change it there first. Fixed words are in src/pages/potato.astro.
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const mon = (d) => MONTH[+d.slice(5, 7) - 1];
/** A date never breaks across two lines. */
const nb = (s) => s.replaceAll(" ", "\u00a0");
export const long = (d) => nb(`${mon(d)} ${+d.slice(8)}`);
export const short = (d) => nb(`${mon(d).slice(0, 3)} ${+d.slice(8)}`);
const span = (a, b) => nb(mon(a) === mon(b) ? `${long(a)} to ${+b.slice(8)}` : `${long(a)} to ${long(b)}`);
const list = (parts) => parts.filter(Boolean).join(", ");

// ── The score ────────────────────────────────────────────────────────────────
/** −$11.66, +$4.20, $0.00 */
export const figure = (n) => (Math.round(n * 100) === 0 ? "$0.00" : `${n < 0 ? "−" : "+"}$${Math.abs(n).toFixed(2)}`);

/** behind | ahead | level | none, from the last point of the score. The potato is always $0.00. */
export function stateOf(score = []) {
  const s = score.at(-1);
  if (!s) return "none";
  const cents = Math.round(s.per100 * 100);
  return cents < 0 ? "behind" : cents > 0 ? "ahead" : "level";
}

/** `old`: today is later than two trading days after the score's date (today > addTradingDays(date, 2)). */
export function headline(state, date, old) {
  if (state === "none") return "My rival is a potato.";
  const now = { behind: "The potato is beating me.", ahead: "I’m beating a potato.", level: "I’m tied with a potato." };
  const then = { behind: "the potato was beating me.", ahead: "I was beating a potato.", level: "I was tied with a potato." };
  return old ? `On ${long(date)}, ${then[state]}` : now[state];
}

export const scoreLine = (opened, s) => `${s.trades} options trades, ${span(opened, s.date)}. Open ones count at the last day’s prices.`;

// ── The last three ───────────────────────────────────────────────────────────
/** The last three finished trades that are public, that the score counts, and that had an analysis. Losses first. */
export function lastThree(rows) {
  const out = [];
  for (const c of [...rows].reverse()) {
    if (c.event !== "exit" || c.carriedIn || c.pctOfRisk == null || !/^(bull|bear|iron condor)/.test(c.kind)) continue;
    if (!rows.some((r) => r.t === c.t && r.date === c.entered && r.analysis)) continue;
    out.push({ t: c.t, from: c.entered, to: c.date, pct: c.pctOfRisk, way: c.kind.startsWith("bull") ? "go up" : c.kind.startsWith("bear") ? "go down" : "stay in a range" });
    if (out.length === 3) break;
  }
  return out.sort((a, b) => (a.pct < 0 ? 0 : 1) - (b.pct < 0 ? 0 : 1));
}
export const said = (c) => `I said it would ${c.way}.`;
export const held = (c) => (c.from === c.to ? `Opened and closed ${short(c.to)}.` : `Opened ${short(c.from)}, closed ${short(c.to)}.`);
export const result = (c) => (c.pct === 0 ? "$0" : `${c.pct < 0 ? "−" : "+"}$${Math.abs(c.pct)}`);

/** `delayed`: the ten-day rule is in force (!sameDayOn), so trades have closed since that this page cannot show. */
export function threeHead(three, delayed) {
  const won = three.filter((c) => c.pct > 0).length, lost = three.filter((c) => c.pct < 0).length, even = 3 - won - lost;
  const score = lost === 3 ? "all lost" : won === 3 ? "all won" : list([won && `${won} won`, lost && `${lost} lost`, even && `${even} even`]);
  return `${delayed ? "The last three I can show you" : "My last three trades"}: ${score}.`;
}
export const threeLead = (opened, delayed) => `These three opened and closed since ${long(opened)}. ${delayed ? "A trade goes public ten trading days after it is made, win or lose." : "Every trade goes public the day it is made, win or lose."}`;

export function tally(opened, s) {
  const even = s.trades - s.up - s.down - s.open;
  return `All ${s.trades} since ${long(opened)}: ${list([`${s.up} won`, `${s.down} lost`, even && `${even} even`, `${s.open} still open`])}.`;
}

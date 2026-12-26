// /book from the switch day, as code (stock-analyst-platform#4707): the derivations, the words each trade is
// told with and the three drawings. Lifted from the approved design (stock-analyst-platform
// ai-team/design/assets/book-4707-2026-12-22/art.mjs), with Growth's four wording changes. Pure: no clock and
// no hand-typed figure, so the page and the share image cannot disagree. A spread's money math is
// record.mjs `spreadMath`, the same one the desk's figures are checked against.
import { rowIsDebit, spreadMath, usd } from "./record.mjs";
import { QUESTION } from "./words.mjs";

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const utc = (d) => new Date(`${d}T00:00:00Z`);
/** "Dec 18". */
export const md = (d) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}`;
/** "Fri Dec 18". */
export const dmd = (d) => `${DOW[utc(d).getUTCDay()]} ${md(d)}`;
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const expiryText = (d) => `${MON[+d.slice(5, 7) - 1]} ’${d.slice(2, 4)}`;

const r2 = (n) => Math.round(n * 100) / 100;
const usd2 = (n) => "$" + Math.abs(n).toFixed(2);
/** "+$0.40" or "−$5.00", with a true minus sign. */
export const signed = (n) => (n < 0 ? "−" : "+") + usd2(n);
const signedPct = (n) => {
  const p = Math.round(n);
  return (p > 0 ? "+" : p < 0 ? "−" : "") + Math.abs(p) + "%";
};
export const tone = (n) => (n > 0 ? "up" : n < 0 ? "down" : "flat");
const moved = (n) => (n > 0 ? `up ${usd2(n)}` : n < 0 ? `down ${usd2(n)}` : "even");
/** The big figure: a signed amount, or $0.00. */
export const figure = (n) => (r2(n) === 0 ? "$0.00" : signed(n));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ── The score's words ────────────────────────────────────────────────────────
/** What the scorecard says, from the last point; null before the first one. */
export function scoreWords({ opened, score = [] }) {
  const s = score.at(-1);
  if (!s) return null;
  const flat = s.trades - s.open - s.up - s.down;
  const tally = !(s.up + s.down + flat)
    ? [plural(s.trades, "trade"), "all still open"]
    : [plural(s.trades, "trade"), `${s.up} won`, `${s.down} lost`, flat ? `${flat} flat` : null, `${s.open} open`].filter(Boolean);
  return { s, stamp: `Since ${md(opened)} · at ${dmd(s.date)}’s close`, head: figure(s.per100), bench: figure(s.spx), unit: "per $100 risked, same money, same days", tally };
}

/** Shares are listed and never scored (ADR 1195 Amendment 1). `c` is one entry of `positions().closed`. */
const isShares = (c) => c.row.kind === "shares";
/** A close the score does not count, and so drawn dashed: opened before the record, or shares. */
export const outsideScore = (c) => c.carried || isShares(c);

/** What a close's dollars are of. */
export const per = (c) => (isShares(c) ? "a share" : "a unit");

/** The line under the closed tiles. It describes the tiles, so it counts the dashed ones themselves. */
export function closedKey(opened, closed) {
  const units = "% is of the money at risk; $ is one unit.";
  const shares = closed.some(isShares);
  const older = closed.filter((c) => c.carried && !isShares(c));
  if (!older.length) return shares ? `${units} Dashed: shares, which are listed and not scored.` : units;
  const lost = older.filter((c) => c.result < 0).length;
  const unknown = older.filter((c) => c.result == null).length;
  const said = [(lost || !unknown) && `${lost || "none"} of them lost`, unknown && `${unknown} ${unknown === 1 ? "has" : "have"} no recorded result`].filter(Boolean).join(", ");
  return `${units} Dashed: ${plural(older.length, "trade")} opened before ${md(opened)}, when the score starts; ${said}.${shares ? " Dashed too: shares, which are not scored." : ""}`;
}

// ── A row's words ────────────────────────────────────────────────────────────
const NAMES = { "bull call": "bull call spread", "bear put": "bear put spread", "bull put": "bull put spread", "bear call": "bear call spread", "iron condor": "iron condor" };
/** "285/295 bull call spread · Mar ’27", "Shares". */
export function structure(r) {
  if (r.kind === "shares") return r.paid === false ? "Shares, sold short" : "Shares";
  if (!r.kind) return "Options";
  const strikes = r.kind === "iron condor" ? r.strikes?.join("/") : r.lo != null ? `${r.lo}/${r.hi}` : "";
  return [strikes, NAMES[r.kind]].filter(Boolean).join(" ").replace(/^./, (c) => c.toUpperCase()) + (r.exp ? ` · ${expiryText(r.exp)}` : "");
}

/** The most a spread can make and lose, one unit; null for shares, a trade with no structure, or a changed one. */
export const math = (r) => (r.event === "adjust" ? null : spreadMath({ ...r, event: "entry" }));
const breakevens = (m) => m.breakevens ?? [m.breakeven];
const firstFigure = (r) => (rowIsDebit(r) ? "Paid" : r.kind === "shares" ? "Sold short at" : "Credit");

/** The figures of an open trade, as label and value pairs; null for an add or a change, which are said instead. */
export function stats(r) {
  if (r.event === "adjust" || r.event === "add") return null;
  const m = math(r);
  return [[firstFigure(r), usd(r.unit)], ...(m ? [["Max gain", usd(m.maxGain)], ["Max loss", usd(m.maxLoss)]] : [])];
}
/** "$4.45 debit", "$3.35 credit", "$41.25 a share". */
export const entryShort = (r) => `${usd(r.unit)} ${r.kind === "shares" ? "a share" : rowIsDebit(r) ? "debit" : "credit"}`;

export function priceWords(r) {
  const per = r.kind === "shares" ? "a share" : "a unit";
  if (r.event === "adjust") return `Changed: it now stands at ${usd(r.unit)} ${per}, before ${usd(r.in)}.`;
  return `Added at ${usd(r.unit)} ${per}. A later result does not use this price.`;
}

/**
 * What a close, or the closed half of a roll, is said with. `c` is one entry of `positions().closed`. That a trade
 * was opened before the record is said once, in the key under the tiles, never here.
 */
export function closeWords(c) {
  let how;
  if (c.in == null) how = c.out == null ? "Closed. Result not recorded." : `Closed for ${usd(c.out)}. Result not recorded.`;
  else if (c.otherWay) how = `${c.result < 0 ? "Paid" : "Received"} ${usd(c.out)} to close, on top of ${usd(c.in)} at entry.`;
  else if (c.adjusted) how = `${c.debit === false ? "Bought back" : "Sold"} for ${usd(c.out)}, against ${usd(c.in)} after its adjustment.`;
  else how = c.debit == null ? `Closed for ${usd(c.out)}, against ${usd(c.in)} at entry.` : c.debit ? `Paid ${usd(c.in)}, sold for ${usd(c.out)}.` : `Received ${usd(c.in)}, bought back for ${usd(c.out)}.`;
  const days = c.entered ? daysBetween(c.entered, c.date) : null;
  const held = days == null ? "" : days === 0 ? "Held less than a day." : `Held ${plural(days, "day")}.`;
  const why = c.reason === "target" ? "Closed by the exit order set on day one." : "";
  return [how, held, why].filter(Boolean).join(" ");
}

// ── Derivations ──────────────────────────────────────────────────────────────
const posKey = (r) => `${r.t}${r.kind === "shares" ? " shares" : ""}`;
const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

/** The close a row records: an exit, or what a roll closed. */
function closeOf(r, held) {
  const roll = r.event === "roll";
  const debit = roll || !r.kind ? (roll ? null : rowIsDebit(r)) : rowIsDebit(r);
  // After a leg is taken off, what is left can close the other way; the two figures then add up.
  const otherWay = roll
    ? r.in > 0 && r.out > 0 && Math.abs(Math.abs(r.result) - (r.in + r.out)) < 0.005
    : r.received != null && r.out > 0 && r.received !== rowIsDebit(r);
  return {
    row: r,
    t: r.t,
    date: r.date,
    rolled: roll,
    kind: roll ? null : r.kind,
    in: r.in,
    out: r.out,
    result: r.result,
    // A position sold with no structure read has no known money at risk, so no percentage of it.
    pct: !roll && (r.kind || r.paid !== false) ? r.pctOfRisk : undefined,
    debit,
    otherWay,
    entered: r.entered ?? held?.since,
    carried: !!(roll ? r.outCarriedIn : r.carriedIn),
    reason: r.reason,
    adjusted: r.adjusted,
  };
}

/** Open positions and closes from the rows alone (ledger order in, newest first out). */
export function positions(rows) {
  const open = new Map(), closed = [];
  for (const r of [...rows].sort((a, b) => -newest(a, b))) {
    const k = posKey(r), held = open.get(k);
    if (r.event === "add" || r.event === "adjust") {
      // A change is a new cost and perhaps new strikes: the position is shown as it now stands.
      if (held && r.event === "adjust") held.row = { ...r, analysis: r.analysis ?? held.row.analysis };
      continue;
    }
    if (r.event === "exit") {
      closed.push(closeOf(r, held));
      if (!r.rest) open.delete(k);
      continue;
    }
    if (r.event === "roll") closed.push(closeOf(r, held));
    open.set(k, { row: r, since: r.date });
  }
  return { open: [...open.values()].map((p) => ({ ...p, date: p.since })).sort(newest), closed: closed.reverse().sort(newest) };
}

/** The newest day's rows, the later order of the day first. */
export function latestDay(rows) {
  const day = rows.reduce((a, r) => (r.date > a ? r.date : a), "");
  return { day, rows: rows.filter((r) => r.date === day).reverse() };
}

/** A closed trade in one figure: of the money at risk, else dollars a unit, else that there is none. */
export const tileFigure = (c) => (c.pct != null ? signedPct(c.pct) : c.result != null ? signed(c.result) : "not recorded");

// ── The colours of the drawings: the light theme's tokens (pinned to them by a test) ──
export const COLORS = { bg: "#F7F3EA", card: "#FCFAF4", ink: "#211D17", sec: "#4C463D", muted: "#6B6358", rule: "#CFC7B6", index: "#867D69", accent: "#23436F", bronze: "#8A5A12", up: "#14684B", down: "#A33028" };
const C = COLORS;
const inkOf = (n) => (n > 0 ? C.up : n < 0 ? C.down : C.ink);

// ── The score, the AI against the index ──────────────────────────────────────
export function scoreSvg(series, { w = 343, h = 176, fs = 12, stroke = 2.5, right = 84 } = {}) {
  if (!series?.length) return "";
  const all = [0, ...series.map((p) => p.per100), ...series.map((p) => p.spx)];
  const lo = Math.min(...all), hi = Math.max(...all), pad = Math.max((hi - lo) * 0.16, 2);
  const top = fs * 1.2, bottom = fs * 2, left = fs * 2;
  const x0 = utc(series[0].date).getTime(), x1 = utc(series.at(-1).date).getTime();
  const x = (d) => (x1 === x0 ? (w - right) / 2 : left + ((utc(d).getTime() - x0) / (x1 - x0)) * (w - right - left));
  const y = (v) => top + ((hi + pad - v) / (hi - lo + 2 * pad)) * (h - top - bottom);
  const line = (key) => series.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)} ${y(p[key]).toFixed(1)}`).join("");
  const last = series.at(-1);
  let ly = y(last.per100), sy = y(last.spx);
  const gap = fs * 2.5;
  if (Math.abs(ly - sy) < gap) {
    const mid = (ly + sy) / 2, up = last.per100 >= last.spx ? -1 : 1;
    ly = mid + (up * gap) / 2;
    sy = mid - (up * gap) / 2;
  }
  const few = series.length <= 6;
  const worst = series.reduce((a, p) => (p.per100 < a.per100 ? p : a), series[0]), best = series.reduce((a, p) => (p.per100 > a.per100 ? p : a), series[0]);
  // Keep from the newest back, dropping any that would print over the one kept after it.
  const apart = (list, min) => [...list].reverse().reduce((kept, p) => (!kept.length || x(kept[0].date) - x(p.date) >= min ? [p, ...kept] : kept), []);
  const marks = few ? series : series.filter((p) => p === worst || p === best || p === last);
  const labelled = apart(marks, fs * 3.8).filter((p) => p !== last);
  const ticks = apart(few ? series : [series[0], series[Math.floor(series.length / 2)], last], fs * 3.8);
  const lx = w - right + fs * 0.7;
  const said = series.map((p) => `${md(p.date)}: the AI ${moved(p.per100)}, S&P 500 ${moved(p.spx)}`).join(". ");
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(`The TwiceOver portfolio per $100 risked against the S&P 500, same money and days. ${said}.`)}">
<line x1="${left}" x2="${w - right}" y1="${y(0)}" y2="${y(0)}" stroke="${C.rule}" stroke-width="1"/>
<text x="0" y="${y(0) + fs * 0.35}" font-size="${fs}" fill="${C.muted}">$0</text>
<path d="${line("spx")}" fill="none" stroke="${C.index}" stroke-width="${stroke * 0.75}" stroke-dasharray="${stroke * 2} ${stroke * 1.6}"/>
<path d="${line("per100")}" fill="none" stroke="${C.ink}" stroke-width="${stroke}" stroke-linejoin="round"/>
${few ? series.map((p) => `<circle cx="${x(p.date)}" cy="${y(p.spx)}" r="${stroke}" fill="${C.index}"/><circle cx="${x(p.date)}" cy="${y(p.per100)}" r="${stroke * 1.5}" fill="${C.ink}"/>`).join("") : `<circle cx="${x(last.date)}" cy="${y(last.per100)}" r="${stroke * 1.6}" fill="${C.ink}"/>`}
${labelled.map((p) => `<text x="${x(p.date)}" y="${y(p.per100) + (p.per100 <= p.spx ? fs * 1.5 : -fs * 0.75)}" font-size="${fs}" text-anchor="${p === series[0] ? "start" : "middle"}" fill="${C.ink}">${signed(p.per100)}</text>`).join("")}
<text x="${lx}" y="${ly - fs * 0.1}" font-size="${fs}" font-weight="700" fill="${C.ink}">AI</text><text x="${lx}" y="${ly + fs * 1.05}" font-size="${fs}" font-weight="700" fill="${C.ink}">${signed(last.per100)}</text>
<text x="${lx}" y="${sy - fs * 0.1}" font-size="${fs}" fill="${C.muted}">S&amp;P 500</text><text x="${lx}" y="${sy + fs * 1.05}" font-size="${fs}" fill="${C.muted}">${signed(last.spx)}</text>
${ticks.map((p, i) => `<text x="${x(p.date)}" y="${h - fs * 0.4}" font-size="${fs}" fill="${C.muted}" text-anchor="${i === 0 && series.length > 1 ? "start" : "middle"}">${md(p.date)}</text>`).join("")}
</svg>`;
}

// ── The trade laid over the analysis it started from ─────────────────────────
export function tradeSvg(r, { w = 319, h = 168, fs = 11.5, k = 1 } = {}) {
  // An add's price is not the position's, so a breakeven drawn from it would be wrong.
  if (r.event === "adjust" || r.event === "add" || r.byHand || !r.near || !r.mid || !r.kind) return "";
  const m = math(r);
  // Our analysis ends at 3 months; a 6-month price in an older row is not drawn.
  const horizons = [r.near, r.mid];
  const levels = [];
  if (m) breakevens(m).forEach((v) => levels.push({ v, text: `breakeven ${usd(v)}`, kind: "be" }));
  else levels.push({ v: r.unit, text: `${r.paid === false ? "sold" : "bought"} ${usd(r.unit)}`, kind: "be" });
  const strikes = r.kind === "iron condor" ? (r.strikes ? [r.strikes[1], r.strikes[2]] : []) : r.lo != null ? [r.lo, r.hi] : [];
  strikes.forEach((v) => levels.push({ v, text: `strike ${usd(v)}`, kind: "strike" }));
  if (r.exit) levels.push({ v: r.exit.level, text: `exit ${r.exit.op === "<" ? "under" : "above"} ${usd(r.exit.level)}`, kind: "exit" });
  const values = [...levels.map((l) => l.v), ...horizons.map((p) => p[1])];
  const lo = Math.min(...values), hi = Math.max(...values), pad = (hi - lo) * 0.1 || 1;
  const right = 108 * k, top = fs * 2.6, bottom = fs * 1.9, left = 4;
  const y = (v) => top + ((hi + pad - v) / (hi - lo + 2 * pad)) * (h - top - bottom);
  // A trade that expires later gets a third step, up to its expiry: the projection ends before it.
  const stops = [r.date, ...horizons.map((p) => p[0]), ...(r.exp && r.exp > r.mid[0] ? [r.exp] : [])];
  const last = stops.length - 1;
  const step = (w - right - left - 18 * k) / last;
  const x = (d) => {
    let i = 0;
    while (i < last - 1 && d > stops[i + 1]) i++;
    const a = utc(stops[i]).getTime(), b = utc(stops[i + 1]).getTime();
    return left + step * (i + Math.min(1, Math.max(0, (utc(d).getTime() - a) / (b - a || 1))));
  };
  const xe = r.exp ? x(r.exp) : left + step * last;
  const above = (v) => ({ y: top, h: y(v) - top }), below = (v) => ({ y: y(v), h: h - bottom - y(v) });
  // Where the trade gains: between a condor's breakevens, else one side of the breakeven or the price.
  const edge = m ? breakevens(m)[0] : r.unit;
  let zone;
  if (r.kind === "iron condor") zone = m ? { y: y(m.breakevens[1]), h: y(m.breakevens[0]) - y(m.breakevens[1]) } : null;
  else if (r.kind === "bull call" || r.kind === "bull put") zone = above(edge);
  else if (r.kind === "bear put" || r.kind === "bear call") zone = below(edge);
  else zone = r.paid === false ? below(r.unit) : above(r.unit);
  // Right-hand labels, pushed apart so none overlaps.
  const labels = levels.map((l) => ({ ...l, ly: y(l.v) })).sort((a, b) => a.ly - b.ly);
  const min = fs * 1.15;
  for (let i = 1; i < labels.length; i++) if (labels[i].ly - labels[i - 1].ly < min) labels[i].ly = labels[i - 1].ly + min;
  const over = labels.length ? labels.at(-1).ly - (h - bottom) : 0;
  if (over > 0) {
    labels.at(-1).ly -= over;
    for (let i = labels.length - 2; i >= 0; i--) if (labels[i + 1].ly - labels[i].ly < min) labels[i].ly = labels[i + 1].ly - min;
  }
  const path = horizons.map((p, i) => `${i ? "L" : "M"}${(left + step * (i + 1)).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
  const said = `${r.t}: our projection ${horizons.map((p) => `${usd(p[1])} by ${md(p[0])}`).join(", ")}. ${levels.map((l) => l.text).join(", ")}. Shaded: where the trade gains${r.exp ? " at expiry" : ""}.`;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(said)}">
${zone ? `<rect x="${left}" y="${zone.y.toFixed(1)}" width="${(xe - left).toFixed(1)}" height="${Math.max(0, zone.h).toFixed(1)}" fill="${C.bronze}" opacity="0.17"/>` : ""}
${labels.map((l) => {
  const ly = y(l.v).toFixed(1);
  const st = l.kind === "be" ? `stroke="${C.ink}" stroke-width="${1.4 * k}"` : l.kind === "exit" ? `stroke="${C.ink}" stroke-width="${1.2 * k}" stroke-dasharray="${2 * k} ${3 * k}"` : `stroke="${C.index}" stroke-width="${0.8 * k}" stroke-dasharray="${5 * k} ${4 * k}"`;
  return `<line x1="${left}" x2="${xe.toFixed(1)}" y1="${ly}" y2="${ly}" ${st}/><line x1="${xe.toFixed(1)}" y1="${ly}" x2="${w - right + 3}" y2="${l.ly.toFixed(1)}" stroke="${C.rule}" stroke-width="${k}"/><text x="${w - right + 6}" y="${(l.ly + fs * 0.35).toFixed(1)}" font-size="${fs}" fill="${l.kind === "strike" ? C.muted : C.ink}"${l.kind === "be" ? ' font-weight="700"' : ""}>${esc(l.text)}</text>`;
}).join("")}
${r.exp ? `<line x1="${xe.toFixed(1)}" x2="${xe.toFixed(1)}" y1="${top}" y2="${h - bottom}" stroke="${C.ink}" stroke-width="${k}"/>` : ""}
<text x="${Math.min(xe, w - right - 2).toFixed(1)}" y="${fs}" font-size="${fs}" fill="${C.sec}" text-anchor="middle">${r.exp ? "expiry" : ""}</text>
<path d="${path}" fill="none" stroke="${C.bronze}" stroke-width="${2.4 * k}" stroke-linejoin="round"/>
${horizons.map((p, i) => {
  const px = left + step * (i + 1);
  return `<circle cx="${px}" cy="${y(p[1])}" r="${3.8 * k}" fill="${C.bronze}" stroke="${C.card}" stroke-width="${1.5 * k}"/><text x="${px}" y="${(y(p[1]) - fs * 0.75).toFixed(1)}" font-size="${fs * 1.05}" font-weight="700" text-anchor="middle" fill="${C.bronze}" paint-order="stroke" stroke="${C.card}" stroke-width="${3 * k}">${usd(Math.round(p[1]))}</text><text x="${px}" y="${h - fs * 0.45}" font-size="${fs}" text-anchor="middle" fill="${C.muted}">${md(p[0])}</text>`;
}).join("")}
</svg>`;
}

// ── The share image (1200 × 630, pure SVG, drawn by resvg at build) ──────────
const SERIF = "Source Serif 4", SANS = "Source Sans 3";
const t = (x, y, size, text, { fill = C.ink, font = SANS, weight = 400, anchor = "start" } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(text)}</text>`;
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect width="44" height="7" rx="3.5" fill="${C.accent}"/><rect x="10" y="14" width="34" height="7" rx="3.5" fill="${C.accent}" opacity="0.55"/>${t(58, 21, 34, "TwiceOver", { font: SERIF, weight: 600 })}</g>`;

/** The two figures side by side: what a screenshot carries. */
function versus(sw, x1, x2, yLabel, yBig, max, column) {
  const size = Math.min(max, Math.floor(column / (0.53 * Math.max(sw.head.length, sw.bench.length))));
  return `${t(x1, yLabel, size * 0.27, "The AI", { weight: 600 })}
${t(x1 - 4, yBig, size, sw.head, { font: SERIF, weight: 600, fill: inkOf(sw.s.per100) })}
<line x1="${x2 - size * 0.34}" x2="${x2 - size * 0.34}" y1="${yLabel - size * 0.2}" y2="${yBig + size * 0.06}" stroke="${C.rule}" stroke-width="3"/>${t(x2, yLabel, size * 0.27, "S&P 500", { fill: C.muted, weight: 600 })}${t(x2 - 4, yBig, size, sw.bench, { font: SERIF, weight: 600, fill: C.muted })}`;
}

export function shareSvg(data) {
  const sw = scoreWords(data);
  if (!sw) return "";
  const [first, second] = [QUESTION.slice(0, QUESTION.indexOf(" with")), QUESTION.slice(QUESTION.indexOf("with"))];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630"><rect width="1200" height="630" fill="${C.bg}"/>
${t(58, 104, 76, first, { font: SERIF, weight: 600 })}
${t(58, 192, 76, second, { font: SERIF, weight: 600 })}
${versus(sw, 66, 656, 320, 472, 156, 490)}
${t(64, 536, 34, `${sw.unit} · since ${md(data.opened)}`, { fill: C.sec })}
<line x1="60" x2="1140" y1="564" y2="564" stroke="${C.ink}" stroke-width="2"/>
${mark(64, 586, 0.85)}
${t(1140, 608, 30, `Every trade: twiceover.io/book · ${dmd(sw.s.date)}`, { fill: C.accent, weight: 600, anchor: "end" })}
</svg>`;
}

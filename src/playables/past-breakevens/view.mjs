/**
 * What "Has it moved past your breakevens after earnings?" prints (definition.md): the figure with its trade line, sentence,
 * chart and stamp, and the form around it. The build prints it and the page's script prints it again, so script off
 * and script on read the same. The count, the sentences and the notes come from ../../report-count/count.mjs.
 *
 * The chart is the Designer's past-breakevens part (blog-handoff-playables.md section 4, drawn for
 * stock-analyst-platform#4764). A solid bar is a report the count holds, and nothing else is solid.
 */
import { UNDER_LINE, money } from "../../report-count/count.mjs";
import { addDays, dayLabel } from "../../analysis/time.mjs";
import { TRADES } from "./form.mjs";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const signed = (v, decimals) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(decimals) + "%";
const strike = (k) => (Number.isInteger(k) ? String(k) : money(k).replace(/[$,]/g, ""));
const dayMonth = (day) => dayLabel(day).replace(/ \d{4}$/, "");
const year = (day) => day.slice(0, 4);

const SAID = {
  "long-call": (net, k) => `${k} call, paid ${net}`,
  "long-put": (net, k) => `${k} put, paid ${net}`,
  "call-debit": (net, k) => `call debit spread, bought the ${k}, paid ${net}`,
  "call-credit": (net, k) => `call credit spread, sold the ${k}, collected ${net}`,
  "put-debit": (net, k) => `put debit spread, bought the ${k}, paid ${net}`,
  "put-credit": (net, k) => `put credit spread, sold the ${k}, collected ${net}`,
  straddle: (net, k) => `${k} straddle, paid ${net}`,
  condor: (net, put, call) => `iron condor, sold ${put} put, ${call} call, collected ${net}`,
};

/** What is ours in a picture: the whole example as served, and its stock price alone once the reader has changed a box. */
export const MADE_UP = Object.freeze({ example: "Made-up example.", price: "Made-up price." });

/** The trade in words, or the company alone before there is one. */
export function tradeLine(r, trade, today) {
  if (!trade) return `${r.company} (${r.symbol})`;
  const expires = trade.expires > addDays(today, 330) ? dayLabel(trade.expires) : dayMonth(trade.expires);
  return `${r.symbol} at ${money(r.price)}: ${SAID[trade.kind](money(trade.net), ...trade.strikes.map(strike))}, expires ${expires}`;
}

/** The chart in words, for a reader who does not see it. */
export function chartLabel(r) {
  const each = r.reports.map((x) => {
    if (x.move === null) return `${dayLabel(x.date)}, move not shown`;
    const moved = x.move === 0 ? "no change" : `${x.move > 0 ? "rose" : "fell"} ${Math.abs(x.move).toFixed(1)}%`;
    const side = r.bes?.length === 2 ? (x.past === "up" ? "upper " : "lower ") : "";
    return `${dayLabel(x.date)}, ${moved}${x.past ? `, past your ${side}breakeven` : ""}`;
  });
  const trade = r.bes ? ` Breakeven${r.bes.length > 1 ? "s" : ""}: ${r.bes.map(money).join(" and ")}. Price today: ${money(r.price)}.` : "";
  return `${r.symbol} after its last ${r.total} reports.${trade} ${each.join(". ")}.`;
}

/**
 * Each breakeven's distance from today's price: `away` in percent for the drawing, `said` as printed, `off` when it is too
 * far away to draw. Worked in whole cents and tenths of a percent: in floating point a distance on an exact half
 * printed a hundredth low, and a breakeven at exactly twice the longest move was left off.
 */
export function distances(r) {
  const cents = (v) => Math.round(v * 100);
  const now = cents(r.price ?? 0);
  const longest = Math.max(10, ...r.reports.map((x) => Math.round(Math.abs(x.move ?? 0) * 10)));
  return (r.bes ?? []).map((price) => {
    const gap = cents(price) - now;
    const size = Math.floor((Math.abs(gap) * 20_000 + now) / (2 * now)) / 100;
    return { price, away: (gap / now) * 100, said: signed(Math.sign(gap) * size, 2), off: Math.abs(gap) * 1000 > 2 * longest * now };
  });
}

const n1 = (v) => +v.toFixed(1);
const text = (cls, x, y, size, words) => `<text class="${cls}" x="${n1(x)}" y="${n1(y)}" font-size="${size}">${words}</text>`;
const line = (cls, x2, y) => `<line class="${cls}" x1="0" x2="${n1(x2)}" y1="${n1(y)}" y2="${n1(y)}"/>`;
const rect = (cls, x, y, w, h) => `<rect class="${cls}" x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}"/>`;

/** Two drawings of one chart: `wide` above 560 px, the phone's at 560 and below. The stylesheet shows one. */
const SIZES = {
  phone: { w: 335, h: 164, gutter: 70, bar: 30, thin: 22, font: 12, figure: 13, row: 15 },
  wide: { w: 712, h: 236, gutter: 96, bar: 58, thin: 42, font: 14, figure: 16, row: 19 },
};

export function chartSvg(r, size) {
  const S = SIZES[size];
  const reports = [...r.reports].reverse();
  const plot = S.w - S.gutter;
  const column = plot / reports.length;
  const bar = Math.min(S.bar, column * 0.56);
  const thin = Math.min(S.thin, column * 0.42);
  const bes = distances(r);

  const drawn = [0, ...reports.map((x) => x.move ?? 0), ...bes.filter((b) => !b.off).map((b) => b.away)];
  const max = Math.max(...drawn);
  const min = Math.min(...drawn);
  const top = S.figure + 6;
  const bottom = S.h - S.figure - 6;
  const Y = (v) => top + ((max - v) / (max - min || 1)) * (bottom - top);
  const zero = Y(0);
  const lines = bes.map((b) => ({ ...b, y: b.off ? (b.away > 0 ? 2 : S.h - 2) : Y(b.away) }));
  const upper = lines.at(-1);
  const lower = lines[0];

  let out = "";
  if (r.state === "count") {
    const from = r.hi !== null ? upper.y : 0;
    out += rect("pb-ground", 0, from, plot, (r.lo !== null ? lower.y : S.h) - from);
  }
  out += line("pb-zero", plot + 5, zero);

  // A hollow bar's figure sits at its end. Where one would touch a breakeven line, every figure on that side of today's
  // price moves across today's line, so they stay on one row. Where that row would touch the other breakeven, they sit
  // just past the breakeven on their own side instead.
  const touches = (x, up) =>
    x.move !== null && !x.past && x.move >= 0 === up &&
    lines.some((l) => !l.off && (up ? l.y < Y(x.move) && l.y > Y(x.move) - S.figure - 5 : l.y > Y(x.move) && l.y < Y(x.move) + S.figure + 5));
  const placeFor = (up) => {
    if (!reports.some((x) => touches(x, up))) return "end";
    const blocked = lines.some((l) => !l.off && (up ? l.y > zero && l.y < zero + S.figure + 5 : l.y < zero && l.y > zero - S.figure - 5));
    return blocked ? "past" : "across";
  };
  const place = { up: placeFor(true), down: placeFor(false) };
  const ownLine = (up) => lines.find((l) => !l.off && (up ? l.y < zero : l.y > zero))?.y ?? zero;

  reports.forEach((x, i) => {
    const middle = (i + 0.5) * column;
    out += text(`pb-date${x.past ? " on" : ""}`, middle, S.h + S.row, S.font, dayMonth(x.date));
    out += text("pb-year", middle, S.h + S.row * 2 - 1, S.font, year(x.date));
    if (x.move === null) {
      out += text("pb-no", middle, zero - 7, S.font, "not shown");
      return;
    }
    let end = Y(x.move);
    if (x.past) {
      // Past always shows past: 4 units beyond its line at the least.
      const crossed = x.past === "up" ? upper : lower;
      if (!crossed.off) end = x.past === "up" ? Math.min(end, crossed.y - 4) : Math.max(end, crossed.y + 4);
      out += rect("pb-past", middle - bar / 2, Math.min(zero, end), bar, Math.abs(end - zero));
    } else {
      const height = Math.max(3, Math.abs(end - zero));
      out += rect("pb-in", middle - thin / 2, (x.move > 0 ? zero - height : x.move < 0 ? zero : zero - 1.5) + 0.75, thin, height - 1.5);
    }
    const up = x.move >= 0;
    const where = x.past ? "end" : place[up ? "up" : "down"];
    const above = where === "across" ? !up : up;
    const at = where === "across" ? zero : where === "past" ? (up ? Math.min : Math.max)(end, ownLine(up)) : end;
    out += text(`pb-v${x.past ? " on" : ""}`, middle, above ? at - 5 : at + S.figure, S.figure, signed(x.move, 1));
  });
  // Over the bars, so that a bar is seen to cross.
  for (const l of lines) if (!l.off) out += line("pb-be", plot + 5, l.y);

  // The gutter: each price beside its line, pushed apart where two would touch.
  const gap = S.font * 2 + 5;
  const tags = [
    { y: zero, price: r.price, under: r.price ? "today" : "0%", cls: "pb-tag" },
    ...lines.map((l) => ({ y: l.y, off: l.off, price: l.price, under: `${l.off ? (l.away > 0 ? "↑ " : "↓ ") : ""}${l.said}`, cls: "pb-tag on" })),
  ].sort((a, b) => a.y - b.y || b.price - a.price);
  const first = S.font + 1;
  const last = S.h - S.font - 1;
  tags.forEach((t, i) => (t.at = Math.max(t.y, first + i * gap)));
  for (let i = tags.length - 1; i >= 0; i--) tags[i].at = Math.min(tags[i].at, i === tags.length - 1 ? last : tags[i + 1].at - gap);
  for (const t of tags) {
    if (!t.off && Math.abs(t.at - t.y) > 3) out += `<path class="pb-lead" d="M${plot + 5} ${n1(t.y)}L${plot + 12} ${n1(t.at)}"/>`;
    if (t.price) out += text(t.cls, S.w, t.at - 1, S.font + 0.5, money(t.price)) + text("pb-sub", S.w, t.at + S.font, S.font, t.under);
    else out += text("pb-sub", S.w, t.at + 4, S.font, t.under);
  }
  return `<svg class="pb-${size}" viewBox="0 0 ${S.w} ${S.h + S.row * 2 + 4}" role="img" aria-label="${esc(chartLabel(r))}">${out}</svg>`;
}

/**
 * The figure: everything that makes the picture true is inside it, so that one screenshot carries it.
 * `mark` says what in it is made up, if anything is (MADE_UP). `script` is false in the served page, where the link to
 * the hidden boxes stays hidden until the script shows them.
 */
export function figureHtml(r, { trade = null, today, asOf, mark = "", script = true }) {
  const lead = esc(r.lead).replace("«", "<b>").replace("»", "</b>");
  return (
    `<figure class="pb" data-state="${r.state}">` +
    `<p class="pb-trade">${mark ? `<b>${mark}</b> ` : ""}${esc(tradeLine(r, trade, today))}. <a href="#pb-numbers" data-change${script ? "" : " data-js hidden"}>${trade ? "Change it" : "Type your numbers"}</a></p>` +
    `<p class="pb-lead-line">${lead}</p><p class="pb-then">${esc(r.then)}</p>` +
    r.notes.map((note) => `<p class="pb-note">${esc(note)}</p>`).join("") +
    chartSvg(r, "phone") +
    chartSvg(r, "wide") +
    `<figcaption>${r.state === "count" ? `<p class="pb-under">${esc(UNDER_LINE)}</p>` : ""}` +
    `<p class="pb-stamp"><span>As of ${dayLabel(asOf)}</span> <span><a href="https://www.tiingo.com" rel="noopener noreferrer">Market Data from Tiingo.com</a></span> <b>twiceover.io</b></p></figcaption></figure>`
  );
}

const box = (name, label, value, { date = false, min = "" } = {}) =>
  `<div class="pb-f" data-f="${name}"${label ? "" : " hidden"}><label for="pb-${name}">${label ?? ""}</label><div class="in">${date ? "" : '<i aria-hidden="true">$</i>'}` +
  `<input id="pb-${name}" ${date ? `type="date" min="${min}"` : 'type="text" inputmode="decimal"'} autocomplete="off" value="${esc(value)}" aria-describedby="pb-${name}-x"></div><small id="pb-${name}-x"></small></div>`;

/**
 * The whole tool as served: the root the script starts from, with the stocks and the day it reads, the two pickers, the
 * figure and the boxes. `opening` is openingExample()'s answer.
 */
export function toolHtml({ stocks, today, opening: { stock, form, trade, result } }) {
  const option = (value, label, picked) => `<option value="${esc(value)}"${picked ? " selected" : ""}>${esc(label)}</option>`;
  const words = TRADES[form.kind];
  return (
    `<div data-past data-asof="${today}" data-stocks="${esc(JSON.stringify(stocks))}"><div class="pb-pick" data-js hidden>` +
    `<div><label for="pb-stock">Stock</label><select id="pb-stock">${stocks.map((s) => option(s.symbol, `${s.symbol} · ${s.company}`, s === stock)).join("")}</select></div>` +
    `<div><label for="pb-kind">Your trade</label><select id="pb-kind">${Object.entries(TRADES).map(([id, t]) => option(id, t.name, id === form.kind)).join("")}</select></div></div>` +
    `<div data-out>${figureHtml(result, { trade, today, asOf: today, mark: MADE_UP.example, script: false })}</div>` +
    `<section class="pb-num" id="pb-numbers" data-js hidden aria-labelledby="pb-h"><h2 class="lab" id="pb-h">Your numbers</h2><div class="pb-fs">` +
    box("price", "Stock price now", form.price) +
    box("expires", "Expires", form.expires, { date: true, min: today }) +
    box("k1", words.strikes[0], form.k1) +
    box("k2", words.strikes[1], form.k2) +
    box("net", words.net, form.net) +
    `</div><p class="pb-help pb-ours" data-ours hidden></p><p class="pb-help pb-ours" data-hint hidden></p><p class="pb-help" data-help${words.help ? "" : " hidden"}>${words.help}</p><p class="pb-say vh" data-say aria-live="polite"></p><p class="vh" data-asked role="status"></p></section></div>`
  );
}

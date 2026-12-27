// The graphics of the public stock pages (stock-analyst-platform#4594). Pure SVG strings from a record:
// no script, no data call, no number that is not in the record. Bars use percentage coordinates, so they
// stay crisp at any width; the price line has one drawing per breakpoint, as on the home page.
import * as W from "./words.mjs";

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const C = { ink: "#211D17", sec: "#4C463D", muted: "#6B6358", strong: "#CFC7B6", line: "#E2DCCF", accent: "#23436F", bronze: "#8A5A12", raised: "#FFFFFF", up: "#14684b", down: "#a33028" };
const f = (n) => Math.round(n * 10) / 10;
const days = (a, b) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000);

/** The report is marked on the time axis only when it is near enough not to squash the price line. */
export const REPORT_MARK_DAYS = 21;

export function priceChart(r, { w, h, fs, stroke = 2, cls = "", flag = true }) {
  const closes = r.chart.map((c) => c[1]);
  const n = closes.length;
  const to = flag && r.report ? days(W.etDay(r.asOf), r.report.date) : null;
  const mark = to !== null && to >= 0 && to <= REPORT_MARK_DAYS;
  // The top row holds the key to the two averages (left) and the report flag's name (right). Labels on the
  // lines themselves would sit on top of the price on half the charts.
  const left = 1, top = fs * 2, bottom = fs * 1.9, right = fs * 0.6;
  // Sessions between the last close and the report, floored so the flag never sits on the last price.
  const gap = mark ? Math.max((to * 5) / 7, n * 0.09) : 0;
  const x = (i) => left + (i / (n - 1 + gap)) * (w - left - right);
  let lo = Math.min(...closes), hi = Math.max(...closes);
  const span = hi - lo || 1;
  // The app's rule: an average joins the scale only while the closes keep at least 60% of the height.
  const levels = [[r.technicals?.ma50, "50-day"], [r.technicals?.ma200, "200-day"]]
    .filter(([v]) => v !== null && v !== undefined)
    .map(([v, name]) => ({ v: W.num(v), text: `${name} $${v}`, dash: name === "50-day" ? "7 4" : "2 4" }))
    .filter((l) => span / (Math.max(hi, l.v) - Math.min(lo, l.v)) >= 0.6);
  lo = Math.min(lo, ...levels.map((l) => l.v)); hi = Math.max(hi, ...levels.map((l) => l.v));
  const pad = (hi - lo) * 0.07 || 1; lo -= pad; hi += pad;
  const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (h - top - bottom);
  const xe = x(n - 1), xr = mark ? x(n - 1 + gap) : xe;

  // Key: a sample of each line's dash, then its name and value. Widths are estimated, so there is slack.
  let kx = left;
  const key = levels.map((l) => {
    const line = `<line x1="${f(kx)}" x2="${f(kx + fs * 1.3)}" y1="${f(fs * 0.68)}" y2="${f(fs * 0.68)}" stroke="${C.bronze}" stroke-width="${f(stroke * 0.8)}" stroke-dasharray="${l.dash}"/>`;
    const text = `<text x="${f(kx + fs * 1.6)}" y="${f(fs)}" font-size="${fs}" font-weight="600" fill="${C.bronze}">${esc(l.text)}</text>`;
    kx += fs * 1.6 + l.text.length * fs * 0.46 + fs * 0.8;
    return line + text;
  }).join("");

  const months = [];
  r.chart.forEach(([d], i) => { if (i && d.slice(5, 7) !== r.chart[i - 1][0].slice(5, 7)) months.push([i, W.monthYear(d).slice(0, 3)]); });
  const path = closes.map((v, i) => `${i ? "L" : "M"}${f(x(i))} ${f(y(v))}`).join("");
  return `<svg class="price-chart ${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(W.chartAlt(r))}" xmlns="http://www.w3.org/2000/svg" font-family="'Source Sans 3',sans-serif">
${levels.map((l) => `<line x1="${left}" x2="${f(xr)}" y1="${f(y(l.v))}" y2="${f(y(l.v))}" stroke="${C.bronze}" stroke-width="${f(stroke * 0.65)}" stroke-dasharray="${l.dash}"/>`).join("")}
<path d="${path}" fill="none" stroke="${C.ink}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="${f(xe)}" cy="${f(y(closes[n - 1]))}" r="${f(stroke * 2.2)}" fill="${C.ink}"/>
${key}
${mark ? `<g data-until="${r.reportNoticeFrom}"><line x1="${f(xr)}" x2="${f(xr)}" y1="${f(fs * 1.4)}" y2="${f(h - bottom)}" stroke="${C.accent}" stroke-width="${stroke}" stroke-dasharray="3 3"/>
<text text-anchor="end" x="${f(w - 1)}" y="${f(fs)}" font-size="${fs}" font-weight="700" fill="${C.accent}">Report ${esc(W.dayShort(r.report.date))}</text></g>` : ""}
<line x1="${left}" x2="${w - 1}" y1="${f(h - bottom)}" y2="${f(h - bottom)}" stroke="${C.line}"/>
${months.map(([i, m]) => `<text x="${f(x(i))}" y="${f(h - fs * 0.35)}" font-size="${fs}" fill="${C.muted}" text-anchor="middle">${m}</text>`).join("")}
</svg>`;
}

/** Where the price sat inside its 52-week range. */
export function rangeBar(r) {
  const { low, high } = r.technicals.range52w;
  const at = Math.max(0, Math.min(1, (W.num(r.price.value) - W.num(low)) / (W.num(high) - W.num(low))));
  const p = f(Math.max(2, Math.min(98, at * 100)));
  return `<svg width="100%" height="14" aria-hidden="true"><rect x="0" y="5" width="100%" height="4" rx="2" fill="${C.line}"/><rect x="0" y="5" width="${p}%" height="4" rx="2" fill="${C.strong}"/><circle cx="${p}%" cy="7" r="6" fill="${C.ink}" stroke="#fff" stroke-width="2"/></svg>`;
}

/** One 3-month return against a shared zero; the dashed line is the peer median. */
export function returnBar(value, { min, max, median, own }) {
  const pos = (v) => f(((v - min) / (max - min)) * 100);
  const z = pos(0), p = pos(W.num(value));
  return `<svg width="100%" height="22" aria-hidden="true"><rect x="${Math.min(z, p)}%" y="5" width="${f(Math.max(Math.abs(p - z), 0.8))}%" height="12" rx="2" fill="${own ? C.accent : C.strong}"/><line x1="${z}%" x2="${z}%" y1="0" y2="22" stroke="${C.muted}"/>${median === null ? "" : `<line x1="${pos(median)}%" x2="${pos(median)}%" y1="0" y2="22" stroke="${C.bronze}" stroke-width="1.5" stroke-dasharray="3 3"/>`}</svg>`;
}

/** The middle half of past stretches of one length, with its median. */
export function movesBar(row, { min, max }) {
  const pos = (v) => f(((v - min) / (max - min)) * 100);
  const lo = pos(W.num(row.low)), hi = pos(W.num(row.high)), md = pos(W.num(row.median)), z = pos(0);
  return `<svg width="100%" height="24" aria-hidden="true"><line x1="0" x2="100%" y1="12" y2="12" stroke="${C.line}"/><rect x="${lo}%" y="6" width="${f(hi - lo)}%" height="12" rx="3" fill="${C.strong}"/><line x1="${md}%" x2="${md}%" y1="3" y2="21" stroke="${C.ink}" stroke-width="2.5"/><line x1="${z}%" x2="${z}%" y1="0" y2="24" stroke="${C.muted}" stroke-dasharray="2 3"/></svg>`;
}

/** The move after one report: zero in the middle, and the longest move shown fills one side. */
export function reportBar(move, max) {
  const w = max ? Math.max((Math.abs(move) / max) * 50, 0.8) : 0;
  const fill = move > 0 ? C.up : C.down;
  const rect = move ? `<rect x="${f(move > 0 ? 50 : 50 - w)}%" y="5" width="${f(w)}%" height="12" rx="2" fill="${fill}"/>` : "";
  // A move far smaller than the longest one would hide under the zero line: 3 px on its own side always show.
  const stub = move ? `<rect x="50%" y="5" width="3" height="12" fill="${fill}"${move < 0 ? ' transform="translate(-3 0)"' : ""}/>` : "";
  return `<svg width="100%" height="22" aria-hidden="true">${stub}${rect}<line x1="50%" x2="50%" y1="0" y2="22" stroke="${C.muted}"/></svg>`;
}

/** The panel's own colours: its ground, which every word on the chart wears as a halo, and its quiet text. */
const P = { ground: "#F3E5C3", muted: "#60594F" };

/**
 * The projection: closes, the price it started from, and the one projected price, on a true time scale that ends at
 * its date. The app's own chart (twiceover-app outlook-page-chart.ts) without its 2-week and 6-month points. The
 * dotted line stands on the day of the starting price, not of the analysis.
 */
export function projectionChart(r, { w, h }) {
  const p = r.projection;
  const from = W.num(p.from), to = W.num(p.price);
  const wrong = p.wrong ? { ...p.wrong, v: W.num(p.wrong.price) } : null;
  const closes = (r.chart ?? []).filter(([d]) => d <= p.fromDay);
  const first = closes[0]?.[0] ?? p.fromDay;
  const left = 4, right = 30, rises = to >= from;
  const x = (d) => left + (days(first, d) / days(first, p.date)) * (w - left - right);
  const all = [...closes.map((c) => c[1]), from, to, ...(wrong ? [wrong.v] : [])];
  const lo = Math.min(...all), hi = Math.max(...all);
  // Room for the price over or under its point, and for the two rows of dates.
  const top = 40, bottom = h - 34 - (rises ? (Math.min(from, to) > lo ? 16 : 0) : 22);
  const y = (v) => (hi === lo ? (top + bottom) / 2 : bottom - ((v - lo) / (hi - lo)) * (bottom - top));
  const s = { x: x(p.fromDay), y: y(from) }, e = { x: x(p.date), y: y(to) };
  const text = (at, words, { size = 12, bold = false, fill = P.muted, anchor = "middle" } = {}) =>
    `<text x="${f(at.x)}" y="${f(at.y)}" text-anchor="${anchor}" font-size="${size}"${bold ? ' font-weight="600"' : ""} fill="${fill}" stroke="${P.ground}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(words)}</text>`;

  const words = wrong && W.wrongLine(wrong);
  const label = wrong && { x: Math.min(s.x + 5, w - 5.9 * words.length), y: y(wrong.v) + (wrong.side === "below" ? 15 : -6) };
  // The highest and lowest close, unless the words would stand beside the starting point and be taken for it, or run
  // into the words of the line that proves the call wrong. That line stays.
  const ends = !closes.length ? [] : [
    [closes.reduce((m, c) => (c[1] > m[1] ? c : m)), -6],
    [closes.reduce((m, c) => (c[1] < m[1] ? c : m)), 15],
  ].flatMap(([[d, v], shift]) => {
    const at = { x: Math.min(Math.max(x(d), 54), s.x - 57), y: y(v) + shift };
    if (label && at.x + 54 > label.x && Math.abs(at.y - label.y) < 14) return [];
    return at.x + 57 > s.x - 20 && Math.abs(at.y - s.y) < 45 ? [] : [text(at, W.closeLabel(d, v))];
  });
  const line = (pts) => pts.map((q) => `${f(q.x)},${f(q.y)}`).join(" ");
  return `<svg class="proj-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(W.projectionAlt(r))}" xmlns="http://www.w3.org/2000/svg" font-family="'Source Sans 3',sans-serif">
<line x1="${f(s.x)}" x2="${f(s.x)}" y1="16" y2="${h - 24}" stroke="${P.muted}" stroke-dasharray="2 3" opacity=".7"/>
${wrong ? `<line x1="${f(s.x)}" x2="${f(e.x)}" y1="${f(y(wrong.v))}" y2="${f(y(wrong.v))}" stroke="${C.ink}" stroke-width="1.25" stroke-dasharray="5 4"/>` : ""}
${closes.length ? `<polyline points="${line([...closes.map(([d, v]) => ({ x: x(d), y: y(v) })), s])}" fill="none" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"/>` : ""}
<polyline points="${line([s, e])}" fill="none" stroke="${C.bronze}" stroke-width="2.25"/>
<circle cx="${f(s.x)}" cy="${f(s.y)}" r="4" fill="${C.ink}"/><circle cx="${f(e.x)}" cy="${f(e.y)}" r="5" fill="${C.bronze}"/>
${text({ x: Math.max(s.x, 20), y: 11 }, W.dayShort(p.fromDay))}
${closes.length ? text({ x: left, y: h - 8 }, W.monthYear(first).slice(0, 3), { anchor: "start" }) : ""}
${text({ x: e.x, y: h - 8 }, W.dayShort(p.date), { bold: true, fill: C.ink })}
${ends.join("")}
${text({ x: e.x, y: e.y + (rises ? -10 : 21) }, p.price, { size: 17, bold: true, fill: C.ink })}
${wrong ? text(label, words, { size: 13, fill: C.ink, anchor: "start" }) : ""}
</svg>`;
}

export const mark =(size, x = 0, y = 0) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 32 32"><rect x="5" y="11" width="22" height="3.4" rx="1.7" fill="${C.accent}"/><rect x="10" y="18" width="17" height="3.4" rx="1.7" fill="${C.accent}" opacity=".55"/></svg>`;

/**
 * 1200 × 630, one per stock. Dated, evidence only: whoever shows it caches it, so it carries no projection and
 * no report flag, which would still point ahead after the report.
 */
export function shareSvg(r, credit) {
  const chart = priceChart(r, { w: 1080, h: 320, fs: 26, stroke: 3.5, flag: false }).replace('<svg class="price-chart "', '<svg x="60" y="232" width="1080" height="320"');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="'Source Sans 3',sans-serif">
<rect width="1200" height="630" fill="#F7F3EA"/><rect x="28" y="24" width="1144" height="544" rx="22" fill="#FFFFFF" stroke="${C.ink}" stroke-width="3"/>
<text x="60" y="122" font-family="'Source Serif 4',serif" font-weight="600" font-size="84" fill="${C.ink}">${esc(r.ticker)}</text>
<text x="1140" y="84" text-anchor="end" font-size="30" fill="${C.sec}">${esc(r.company)}</text>
<text x="1140" y="122" text-anchor="end" font-size="28" font-weight="600" fill="${C.ink}">Analysis · ${esc(W.dayLong(W.etDay(r.asOf)))}</text>
<text x="60" y="190" font-family="'Source Serif 4',serif" font-weight="600" font-size="42" fill="${C.ink}">${esc(W.headline(r))}</text>
${chart}
${mark(46, 28, 576)}<text x="80" y="610" font-family="'Source Serif 4',serif" font-weight="600" font-size="30" fill="${C.ink}">TwiceOver</text>
<text x="1172" y="609" text-anchor="end" font-size="28" font-weight="600" fill="${C.accent}">${esc(W.address(r))}</text>
<text x="560" y="608" text-anchor="middle" font-size="20" fill="${C.muted}">${esc(credit)}</text>
</svg>`;
}

/** The index page's share image, and the stand-in for any stock whose own image is not built. No figure. */
export function neutralShareSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="'Source Sans 3',sans-serif">
<rect width="1200" height="630" fill="#F7F3EA"/>
${mark(72, 80, 76)}<text x="164" y="128" font-family="'Source Serif 4',serif" font-weight="600" font-size="48" fill="${C.ink}">TwiceOver</text>
<text x="88" y="360" font-family="'Source Serif 4',serif" font-weight="600" font-size="112" fill="${C.ink}">Stock analyses</text>
<text x="92" y="436" font-size="40" fill="${C.sec}">Dated. Price, peers, sector, macro and filings.</text>
<text x="92" y="556" font-size="34" font-weight="600" fill="${C.accent}">twiceover.io/analysis</text>
</svg>`;
}

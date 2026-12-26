/**
 * The one drawing of an analysis on twiceover.io (stock-analyst-platform#4727): the call in a word, the price
 * and its date, and the chart. Every place shows this drawing; a place differs only by its row in PLACES.
 * Every word and figure of the call is the captured page's own (`read.outlook`), never worked out here.
 * It ends at 3 months: a price for a later date is never drawn or said, whatever the file holds.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
const day = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
/** The same day three months earlier: as much past as future, so the call's day stands in the middle. */
const threeBack = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - 3, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 4, Math.min(d, lastDay))).toISOString().slice(0, 10);
};
const f = (v) => Number(v.toFixed(1));

/** w and h are the size a place draws at. word/label/line/big: type sizes. ax: the chart's type. near: whether
 *  the 2-week price is written (a small place marks it with its point alone). dates: false
 *  leaves the quiet line out, where the chart needs the room. to: the link picture's static face
 *  has no arrow. */
export const PLACES = {
  desk: { w: 496, h: 424, word: 46, label: 17, line: 21, big: 36, ax: 14, r: 6.5, stroke: 2.8, near: true },
  phone: { w: 300, h: 414, word: 38, label: 14.5, line: 16.5, big: 30, ax: 12.5, r: 5, stroke: 2.5, near: true },
  wide: { w: 600, h: 314, word: 38, label: 15, line: 19, big: 31, ax: 13, r: 6, stroke: 2.6, near: true },
  small: { w: 318, h: 292, word: 32, label: 13.5, line: 16, big: 27, ax: 12, r: 5, stroke: 2.4, near: true },
  mini: { w: 206, h: 172, word: 23, label: 0, line: 12.5, big: 19, ax: 11, r: 3.8, stroke: 2, near: false },
  app: { w: 256, h: 280, word: 29, label: 12.5, line: 14, big: 24, ax: 11, r: 4.2, stroke: 2.1, near: true },
  share: { w: 500, h: 372, word: 56, label: 23, line: 26, big: 48, ax: 21, r: 8.5, stroke: 4, near: true, to: "to", dates: false },
};

/** What the picture shows of the file: the 2 weeks and the 3 months, no later date. */
const drawn = (o) => o.horizons.filter((x) => x.horizon === "near" || x.horizon === "mid");

export function spoken(o, ticker) {
  if (!o.horizons.some((x) => x.horizon === "mid")) return `${ticker} at $${o.from}, with its daily closes before.`;
  const h = Object.fromEntries(o.horizons.map((x) => [x.horizon, x]));
  return `Our analysis of ${ticker}: ${o.word.toLowerCase()}. From $${o.from} to $${h.mid.price} by ${day(h.mid.ends)}, ${o.change}.${h.near ? ` Also on the chart: $${h.near.price} by ${day(h.near.ends)}.` : ""}`;
}

/** The page's quiet line, only where the 2 weeks go the other way than the 3 months. Else the chart alone names the other dates. */
export function upFirst(o) {
  const n = (v) => Number(String(v).replace(/,/g, ""));
  const { near, mid } = Object.fromEntries(o.horizons.map((x) => [x.horizon, x]));
  const from = n(o.from);
  if (!near || !mid || (n(near.price) - from) * (n(mid.price) - from) >= 0) return "";
  return `${n(near.price) > from ? "Up" : "Down"} first, to $${near.price} by ${day(near.ends)}`;
}

/** The word, its label, the price line and the quiet line. Returns the last baseline. */
function words(out, g, outlook, mid) {
  let y = g.word * 0.8;
  out.push(`<text class="op-word" x="0" y="${f(y)}" style="font-size:${g.word}px">${outlook.word}</text>`);
  if (g.label) {
    y += g.label * 1.75;
    out.push(`<text class="op-label" x="0" y="${f(y)}" style="font-size:${g.label}px">Our projection</text>`);
  }
  y += g.big * 1.12;
  // A four-digit price takes a smaller line, so that it stays on one.
  const fit = Math.min(1, (g.w * 0.98) / ((outlook.from.length + 13 + outlook.change.length) * g.line * 0.5 + (mid.price.length + 1) * g.big * 0.52));
  out.push(
    `<text class="op-line" x="0" y="${f(y)}" style="font-size:${f(g.line * fit)}px">$${outlook.from} ${g.to ?? "→"} ` +
      `<tspan class="op-big" style="font-size:${f(g.big * fit)}px">$${mid.price}</tspan> by ${day(mid.ends)}<tspan class="op-pct" dx="${f(g.line * 0.5)}">${outlook.change}</tspan></text>`,
  );
  const other = g.label && g.dates !== false ? upFirst(outlook) : "";
  if (other) {
    y += g.line * 1.5;
    out.push(`<text class="op-line" x="0" y="${f(y)}" style="font-size:${f(g.line * 0.86)}px">${other}</text>`);
  }
  return y;
}

export function outlookPictureSvg(place, { ticker, readDay, line, outlook }) {
  const g = PLACES[place];
  const mid = outlook.horizons.find((x) => x.horizon === "mid");
  const out = [`<svg class="op op--${place}" viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="${spoken(outlook, ticker)}" xmlns="http://www.w3.org/2000/svg">`];
  let y = g.word * 0.8;
  if (!mid) out.push(`<text class="op-word" x="0" y="${f(y)}" style="font-size:${g.word}px">$${outlook.from}</text>`);
  else y = words(out, g, outlook, mid);
  // The chart, on a true time axis.
  const top = y + g.ax * 2.7;
  const bottom = g.h - g.ax * 1.9;
  const pts = drawn(outlook).map((x) => ({ ...x, v: Number(String(x.price).replace(/,/g, "")) }));
  const spot = Number(outlook.from.replace(/,/g, ""));
  const closes = line.filter(([d]) => d <= readDay && d >= threeBack(readDay));
  const t0 = utc(closes[0][0]);
  const last = pts[pts.length - 1];
  const t1 = last ? utc(last.ends) : utc(readDay) + 1;
  // The last point stands far enough in for its own figure and date.
  const lastFigure = `$${last?.price ?? ""}`.length * g.ax * 0.36;
  const right = g.w - Math.max(g.r + 1, g.ax * 1.55, lastFigure);
  const X = (iso) => 1 + ((utc(iso) - t0) / (t1 - t0)) * (right - 1);
  const vals = [...closes.map((c) => c[1]), spot, ...pts.map((p) => p.v)];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  // Room for a figure above the highest point and below the lowest.
  const Y = (v) => top + g.ax * 1.5 + ((hi - v) / (hi - lo || 1)) * (bottom - top - g.ax * 3);
  const x0 = X(readDay);
  const y0 = Y(spot);
  const chain = (list) => list.map(([a, b]) => `${f(a)},${f(b)}`).join(" ");
  out.push(
    `<line class="op-now" x1="${f(x0)}" x2="${f(x0)}" y1="${f(top - g.ax * 0.45)}" y2="${f(bottom)}"/>`,
    `<text class="op-ax" x="${f(x0)}" y="${f(top - g.ax * 0.8)}" text-anchor="middle" style="font-size:${g.ax}px">${day(readDay)}</text>`,
    `<text class="op-ax" x="0" y="${f(g.h - g.ax * 0.45)}" style="font-size:${g.ax}px">${day(closes[0][0])}</text>`,
    `<polyline class="op-hist" style="stroke-width:${f(g.stroke * 0.68)}" points="${chain([...closes.map(([d, v]) => [X(d), Y(v)]), [x0, y0]])}"/>`,
    `<polyline class="op-path" style="stroke-width:${g.stroke}" points="${chain([[x0, y0], ...pts.map((p) => [X(p.ends), Y(p.v)])])}"/>`,
    `<circle class="op-start" cx="${f(x0)}" cy="${f(y0)}" r="${f(g.r * 0.85)}"/>`,
  );
  pts.forEach((p, i) => {
    const x = X(p.ends);
    const py = Y(p.v);
    const main = p.horizon === "mid";
    out.push(`<circle class="op-pt" cx="${f(x)}" cy="${f(py)}" r="${main ? g.r : f(g.r * 0.72)}"/>`);
    if (p.horizon === "near" && !g.near) return;
    const before = i ? pts[i - 1].v : spot;
    const after = pts[i + 1]?.v;
    const rises = p.v >= before;
    const size = g.ax * (main ? 1.28 : 1.14);
    // A figure stands on the side of its point the line does not pass: over a high, under a low, and beside a
    // point the line runs straight through.
    const through = after !== undefined && after >= p.v === rises;
    const above = through ? !rises : rises;
    const half = `$${p.price}`.length * size * 0.27;
    // A centred figure close to the start keeps off the dashed line.
    const dx = through ? g.r * 0.9 : Math.max(0, x0 + 4 + half - x);
    out.push(
      `<text class="op-fig" x="${f(x + dx)}" y="${f(above ? py - g.r - size * 0.38 : py + g.r + size * 0.95)}" text-anchor="${through ? "start" : "middle"}" style="font-size:${f(size)}px">$${p.price}</text>`,
      `<text class="op-ax op-ax--date" x="${f(x)}" y="${f(g.h - g.ax * 0.45)}" text-anchor="middle" style="font-size:${g.ax}px">${day(p.ends)}</text>`,
    );
  });
  return `${out.join("")}</svg>`;
}

/**
 * The drawings behind the hero deck's cards 1 and 5–7 (stock-analyst-platform#4411; site-prelaunch.md v2.51
 * §2 "Hero deck"; build reference `hero-deck-8-cards-4410-2026-10-18.html`, which is what was signed
 * off and what the numbers below were measured from). v2.52 (#4410, #4422) redrew card 1 (the deck's
 * own Outlook) and card 7 (Insiders) from `hero-deck-cards-v5-4410-2026-10-18.html`.
 *
 * String builders, like `outlook-svg.mjs` beside it, so each drawing is a module this repo can test
 * in isolation. Every figure comes from the page's one fixture (`site-fixture.mjs`); the only numbers
 * typed here are the drawing's own geometry (scales, offsets, label positions).
 *
 * **Two drawings per card, one per width.** Each builder takes `phone` and returns a whole `<svg>`:
 * the phone twin draws at true size (type 10–12.5px, heavier marks, fewer labels) rather than being
 * the desktop one scaled down. CSS swaps them with a container query on `.deck` below 400px
 * (`svg.hc--desk` hides, `svg.hc--phone` shows).
 *
 * Both twins carry the same `role="img"` and label: below 400px the desktop twin is `display:none`, so
 * it is out of the accessibility tree, and only one twin renders at a time (nothing reads twice).
 *
 * Colour comes from `--muted`, `--text`, `--bmark` and the other short names, which `.hc` binds to the
 * site's tokens in `site.css`; the markup is otherwise the artifact's.
 *
 * Card 8 draws the Macro board's tiles, built in `macro-board-svg.mjs`.
 */
import { projectionChartModel } from "./outlook-chart.mjs";
import {
  AS_OF,
  DECK_CLOSE_ISO,
  EARNINGS_HISTORY,
  EXAMPLE,
  INSIDERS,
  INSIDER_FIGURES,
  OPTIONS_CARD,
  OUTLOOK_HISTORY,
  SPOT,
  TICKER,
  money as usd,
} from "./site-fixture.mjs";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESCAPES[c]);

/** Computed coordinates print to one decimal, like the artifact. */
const f = (v) => v.toFixed(1);
const f2 = (v) => Number(v.toFixed(2));

const DAY_MS = 86_400_000;
const days = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const monthDay = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const money = (usd) => `$${Math.abs(usd).toFixed(1)}M`;
/** A horizon is named by its key, never by its place in a list that loses rows. */
const HORIZON_WORDS = { near: "Near", mid: "Mid", far: "Far" };

const svgOpen = (phone, label, w, h) =>
  `<svg class="hc ${phone ? "hc--phone" : "hc--desk"}" viewBox="0 0 ${w} ${h}" ${
    label ? `role="img" aria-label="${esc(label)}"` : `aria-hidden="true"`
  } xmlns="http://www.w3.org/2000/svg">`;

const text = (x, y, anchor, size, fill, body, { family = "var(--mono)", weight } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" text-anchor="${anchor}" font-family="${family}" font-size="${size}"${
    weight ? ` font-weight="${weight}"` : ""
  } fill="${fill}">${esc(body)}</text>`;

/* ── Card 5: the expected-move cone ─────────────────────────────────────────────────────────────── */

/**
 * x by calendar days from the last close, y by percent, a √t curve through the three horizon points:
 * √days is piecewise-linear between (0, 0) and each horizon's (√days, pct).
 */
export function coneHalfWidthPct(horizons, d) {
  const pts = [{ root: 0, pct: 0 }, ...horizons.map((h) => ({ root: Math.sqrt(h.days), pct: h.pct }))];
  const root = Math.sqrt(d);
  for (let i = 1; i < pts.length; i++) {
    if (root <= pts[i].root || i === pts.length - 1) {
      const a = pts[i - 1];
      const b = pts[i];
      return a.pct + ((b.pct - a.pct) * (root - a.root)) / (b.root - a.root);
    }
  }
  return 0;
}

const CONE = {
  desk: {
    w: 440, h: 226, left: 12, right: 428, x0: 104, xFar: 408, yc: 104, pxPerPct: 2.3, histLeft: 16,
    vTop: 22, vBottom: 192, cap: 4, wMark: 1.6, whisker: 8,
    pctSize: 13, pctWeight: 700, tickY: 205, dateY: 218, tickSize: 10.5, dateSize: 9.5,
    tagX: 30, tagW: 60, dot: 4,
    anchors: { near: ["middle", "start", 0, -3], mid: ["middle", "middle", 0, 0], far: ["end", "end", 4, 0] },
    today: true,
  },
  phone: {
    w: 300, h: 164, left: 4, right: 296, x0: 58, xFar: 286, yc: 70, pxPerPct: 1.4, histLeft: 8,
    vTop: 20, vBottom: 128, cap: 3.5, wMark: 1.6, whisker: 7,
    pctSize: 12.5, pctWeight: 700, tickY: 147, dateY: 160, tickSize: 11, dateSize: 10,
    tagX: 28, tagW: 56, dot: 3.5,
    anchors: { near: ["start", "start", -4, -4], mid: ["middle", "middle", 0, 0], far: ["end", "end", 3, 3] },
    today: false,
  },
};

/** Card 5's chart: a month of closes into the read, then the range options price in to each horizon still on
 *  the page. */
export function coneSvg({ phone = false, example = EXAMPLE } = {}) {
  const g = CONE[phone ? "phone" : "desk"];
  const horizons = example.cone.map((h) => ({ ...h, days: days(DECK_CLOSE_ISO, h.landing) }));
  // With no horizon left the price line keeps its scale and nothing opens from the dot.
  const far = horizons.length ? horizons[horizons.length - 1].days : 182;
  const pxPerDay = (g.xFar - g.x0) / far;
  const X = (d) => g.x0 + d * pxPerDay;
  const Y = (pct) => g.yc - pct * g.pxPerPct;

  const into = example.dated ? `the month to ${dayWords(DECK_CLOSE_ISO)},` : "the last month into today at";
  const ranges = horizons
    .map((h) => `${HORIZON_WORDS[h.key]}, plus or minus ${h.pct.toFixed(1)}% through ${monthDay(h.landing).replace(/^(\w)(\w+)/, (_, a, b) => a + b.toLowerCase())}`)
    .join("; ");
  const label = `Price over ${into} $${SPOT.toFixed(2)}${ranges ? `, then the range options price in to each horizon: ${ranges}` : ""}.`;

  // The cone: every 3 days out to the last whole step inside the far horizon, mirrored below.
  const upper = [[g.x0, g.yc]];
  const lower = [[g.x0, g.yc]];
  for (let d = 3; d <= far - 2; d += 3) {
    const w = coneHalfWidthPct(horizons, d) * g.pxPerPct;
    upper.push([X(d), g.yc - w]);
    lower.push([X(d), g.yc + w]);
  }
  const pts = (arr) => arr.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");
  const out = [svgOpen(phone, label, g.w, g.h)];
  // With no range left there is no cone: a flat one would read as options pricing in no move.
  if (horizons.length) {
    out.push(`<polygon points="${pts(upper)} ${pts([...lower].reverse())}" fill="var(--bmark)" fill-opacity=".13" stroke="var(--bmark)" stroke-width="1.3" stroke-linejoin="round"/>`);
  }
  out.push(
    `<line x1="${g.left}" y1="${f(g.yc)}" x2="${g.right}" y2="${f(g.yc)}" stroke="var(--muted)" stroke-dasharray="1 4"/>`,
    `<line x1="${f(g.x0)}" y1="${g.vTop}" x2="${f(g.x0)}" y2="${g.vBottom}" stroke="var(--muted)" stroke-dasharray="2 3"/>`,
  );
  // One whisker per horizon: the range as a bar, its figure above, the window and date beneath.
  horizons.forEach((h) => {
    const x = X(h.days);
    const [pctAnchor, tickAnchor, pctDx, tickDx] = g.anchors[h.key];
    const top = Y(h.pct);
    const bottom = g.yc + h.pct * g.pxPerPct;
    out.push(
      `<line x1="${f(x)}" y1="${f(top)}" x2="${f(x)}" y2="${f(bottom)}" stroke="var(--bmark)" stroke-width="${g.wMark}"/>`,
      `<line x1="${f(x - g.cap)}" y1="${f(top)}" x2="${f(x + g.cap)}" y2="${f(top)}" stroke="var(--bmark)" stroke-width="${g.wMark}"/>`,
      `<line x1="${f(x - g.cap)}" y1="${f(bottom)}" x2="${f(x + g.cap)}" y2="${f(bottom)}" stroke="var(--bmark)" stroke-width="${g.wMark}"/>`,
      text(x + pctDx, top - g.whisker, pctAnchor, g.pctSize, "var(--bmark)", `±${h.pct.toFixed(1)}%`, { weight: g.pctWeight }),
      text(x + tickDx, g.tickY, tickAnchor, g.tickSize, "var(--bmark)", h.tick, { weight: 600 }),
      text(x + tickDx, g.dateY, tickAnchor, g.dateSize, "var(--muted)", monthDay(h.landing)),
    );
  });

  // The month of closes into today, on the same y scale as the cone.
  const hist = OUTLOOK_HISTORY.map((s) => {
    const back = days(s.date, DECK_CLOSE_ISO);
    return [g.x0 - (back * (g.x0 - g.histLeft)) / days(OUTLOOK_HISTORY[0].date, DECK_CLOSE_ISO), g.yc + ((SPOT - Number(s.close)) / SPOT) * 100 * g.pxPerPct];
  });
  out.push(
    `<polyline points="${pts(hist)}" fill="none" stroke="var(--text)" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<circle cx="${f(g.x0)}" cy="${f(g.yc)}" r="${g.dot}" fill="var(--text)"/>`,
    `<rect x="${f(g.x0 - g.tagX)}" y="1" width="${g.tagW}" height="17" rx="2" fill="var(--accent)"/>`,
    text(g.x0, 13, "middle", 11, "var(--color-text-on-accent)", `$${SPOT.toFixed(2)}`, { weight: 700 }),
  );
  if (g.today) {
    out.push(
      ...(example.dated ? [] : [text(g.x0 + 3, g.tickY, "end", g.tickSize, "var(--text)", "TODAY", { weight: 700 })]),
      text(g.x0 + 3, g.dateY, "end", g.dateSize, "var(--muted)", monthDay(DECK_CLOSE_ISO)),
      text(g.histLeft, g.dateY, "start", g.dateSize, "var(--muted)", monthDay(OUTLOOK_HISTORY[0].date)),
    );
  }

  // No report marker: the report date is not on this site (Security, stock-analyst-platform#3046).
  out.push(`</svg>`);
  return out.join("");
}

/** The five-session skew line under card 5's Skew row (62×16). The read's last session has no value
 *  (`null`): that slot stays empty, with no point and no dot, never a value made up for it. */
export function skewSparkSvg() {
  const s = OPTIONS_CARD.skew.fiveSession;
  const held = s.filter((v) => v !== null);
  const lo = Math.min(...held);
  const hi = Math.max(...held);
  const pts = s.flatMap((v, i) => (v === null ? [] : [[2 + i * 14, 12.5 - ((v - lo) / (hi - lo || 1)) * 9]]));
  const last = pts[pts.length - 1];
  return (
    `<svg class="spark" viewBox="0 0 62 16" width="62" height="16" aria-hidden="true">` +
    `<polyline points="${pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")}" fill="none" stroke="var(--muted)" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<circle cx="${f(last[0])}" cy="${f(last[1])}" r="2.4" fill="var(--text)"/></svg>`
  );
}

/* ── Card 6: eight reports, implied against moved ──────────────────────────────────────────────── */

const EH = {
  desk: { w: 440, h: 220, x0: 34, x1: 434, zero: 104, perPct: 9.2, top: 12, bottom: 196, barW: 23, circle: 4.5, ring: 1, labelY: 214 },
  phone: { w: 300, h: 176, x0: 34, x1: 296, zero: 74, perPct: 6.2, top: 12, bottom: 136, barW: 18, circle: 4.5, ring: 1.2, labelY: 157 },
};

export function earningsSvg({ phone = false } = {}) {
  const g = EH[phone ? "phone" : "desk"];
  const c = phone ? f : f2;
  const pitch = (g.x1 - g.x0) / EARNINGS_HISTORY.length;
  const movedMore = EARNINGS_HISTORY.filter((r) => Math.abs(r.moved) > r.implied).length;
  const label = `The last eight reports, oldest first: what options implied against how the stock moved. It moved more than implied ${movedMore === 1 ? "once" : movedMore === 2 ? "twice" : `${movedMore} times`}.`;
  const out = [svgOpen(phone, label, g.w, g.h)];
  const axis = (y, name, strong) => {
    const yy = phone && strong ? g.zero.toFixed(1) : y;
    out.push(
      `<line x1="${phone ? "34.0" : g.x0}" y1="${yy}" x2="${g.x1}" y2="${yy}" stroke="var(${strong ? "--border-strong" : "--border"})"/>`,
      text(29, y + 3.5, "end", 10, "var(--muted)", name),
    );
  };
  axis(g.top, "+10%", false);
  axis(g.zero, "0", true);
  axis(g.bottom, "−10%", false);
  EARNINGS_HISTORY.forEach((r, i) => {
    const cx = g.x0 + pitch * (i + 0.5);
    const half = r.implied * g.perPct;
    const cy = g.zero - r.moved * g.perPct;
    out.push(
      `<rect x="${f(cx - g.barW / 2)}" y="${c(g.zero - half)}" width="${g.barW}" height="${c(half * 2)}" rx="2" fill="var(--faint)" fill-opacity=".28" stroke="var(--muted)" stroke-width=".9"/>`,
      `<circle cx="${f(cx)}" cy="${c(cy)}" r="${g.circle}" fill="var(--text)"/>`,
    );
    if (Math.abs(r.moved) > r.implied) {
      out.push(`<circle cx="${f(cx)}" cy="${c(cy)}" r="8" fill="none" stroke="var(--text)"${g.ring !== 1 ? ` stroke-width="${g.ring}"` : ""}/>`);
    }
  });
  // No report dates or month labels on this site (Security, stock-analyst-platform#3046): the axis
  // states only its direction.
  out.push(
    text(g.x0, g.labelY, "start", phone ? 11 : 10, "var(--muted)", "oldest", phone ? { family: "var(--font-family-sans)" } : {}),
    text(g.x1, g.labelY, "end", phone ? 11 : 10, "var(--muted)", "newest", phone ? { family: "var(--font-family-sans)" } : {}),
    `</svg>`,
  );
  return out.join("");
}

/* ── Card 7: the insider timeline ──────────────────────────────────────────────────────────────── */

const INS = {
  desk: { w: 420, h: 118, x0: 12, x1: 408, axis: 30, tall: 54, bar: 9, tickY: 110, size: 10.5, tick: 3 },
  phone: { w: 280, h: 88, x0: 6, x1: 274, axis: 10, tall: 56, bar: 8, tickY: 83, size: 10, tick: 3 },
};
/** Space kept clear of the window's two ends, so a bar on the first or last day stays in the box. */
const INS_PAD = 6;
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Sells hang below the line, buys stand above it (when the window holds any); height is √dollars,
 *  the largest sell the tallest. The window is the read's own, month ticks at each 1st inside it. */
export function insidersSvg({ phone = false } = {}) {
  const g = INS[phone ? "phone" : "desk"];
  const pxPerDay = (g.x1 - g.x0 - 2 * INS_PAD) / days(INSIDERS.from, INSIDERS.to);
  const X = (iso) => g.x0 + INS_PAD + days(INSIDERS.from, iso) * pxPerDay;
  const maxSell = Math.max(...INSIDERS.sells.map((s) => s.usd));
  // A sale rounds to $0.0M in the read: it still gets a hairline, so it shows on the line.
  const H = (usd) => Math.max(1, g.tall * Math.sqrt(usd / maxSell));
  const largest = INSIDER_FIGURES.largest;
  const buy = INSIDERS.buys[0];
  const firsts = [];
  for (let t = Date.parse(`${INSIDERS.from.slice(0, 7)}-01T00:00:00Z`); t <= Date.parse(`${INSIDERS.to}T00:00:00Z`); ) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    if (iso > INSIDERS.from) firsts.push({ iso, name: MONTH_NAMES[d.getUTCMonth()] });
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  const spoken = (iso) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
  const label = `Officer and director trades from ${spoken(INSIDERS.from)} to ${spoken(INSIDERS.to)}: ${INSIDER_FIGURES.counts.replace(" · ", " and ")}. Sells hang below the line${buy ? ", the buy stands above" : ""}, height is dollar value. ${INSIDER_FIGURES.underPlan.replace(" of", " of the")} were under a 10b5-1 plan. The largest${largest.title ? `, the ${largest.title}` : ""} on ${spoken(largest.date)}, was minus ${largest.usd} million dollars${buy ? `; the one buy, plus ${buy.usd} million` : ""}.`;
  // Two decimals, like the v2.52 artifact (the other drawings print one).
  const t = (x, y, anchor, body) =>
    `<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" font-family="var(--font-family-sans)" font-size="${g.size}" font-weight="600" fill="var(--text)">${esc(body)}</text>`;
  const out = [svgOpen(phone, label, g.w, g.h)];
  out.push(`<line x1="${g.x0}" y1="${g.axis}" x2="${g.x1}" y2="${g.axis}" stroke="var(--border-strong)" stroke-width="1.2"/>`);
  for (const m of firsts) {
    const x = X(m.iso);
    out.push(
      `<line x1="${f2(x)}" y1="${g.axis - g.tick}" x2="${f2(x)}" y2="${g.axis + g.tick}" stroke="var(--border-strong)"/>`,
      `<text x="${f2(x)}" y="${g.tickY}" text-anchor="middle" font-family="var(--font-family-sans)" font-size="${g.size}" fill="var(--muted)">${m.name}</text>`,
    );
  }
  for (const s of INSIDERS.sells) {
    const fill = s.plan ? `fill="var(--muted)" fill-opacity=".75"` : `fill="var(--text)"`;
    out.push(`<rect x="${f2(X(s.date) - g.bar / 2)}" y="${g.axis + 1}" width="${g.bar}" height="${f2(H(s.usd))}" rx="1" ${fill}/>`);
  }
  // The window holds no buy in this read: nothing is drawn above the line.
  if (buy) {
    const bx = X(buy.date) - g.bar / 2;
    const bh = H(buy.usd);
    out.push(`<rect x="${f2(bx)}" y="${f2(g.axis - bh)}" width="${g.bar}" height="${f2(bh)}" rx="1" fill="var(--text)"/>`);
    if (!phone) out.push(t(bx + g.bar / 2, g.axis - bh - 5, "middle", `+${money(buy.usd)}`));
  }
  // The largest sale's label is the desktop twin's; a phone-width card has no room for it.
  if (!phone) {
    out.push(t(X(largest.date) - g.bar / 2 - 5, g.axis + H(largest.usd) - 1, "end", `${largest.title ? `${largest.title} ` : ""}−${money(largest.usd)}`));
  }
  out.push(`</svg>`);
  return out.join("");
}

/* ── Card 1: the Analysis card's drawing (stock-analyst-platform#4746) ───────────────────────────── */

/**
 * A price and a date for each horizon, in a row across the top, each joined to its own point on the
 * projection path beneath. One drawing for every place the analysis is shown: the hero card's two
 * twins (swapped at 360px of band width, `k-dk` / `k-dp`) and the share image. A place differs only
 * by its row in ANALYSIS_SIZES. The scale math is `projectionChartModel`'s.
 */
export const ANALYSIS_SIZES = {
  desk: { cls: "k-dk", w: 496, h: 400, start: { w: 116, price: 30 }, tile: { w: 136, h: 78, gap: 16, date: 16, price: 36 }, axis: 13, r: 6, line: [1.6, 2.5], inset: [14, 58] },
  phone: { cls: "k-dp", w: 300, h: 405, start: { w: 84, price: 21 }, tile: { w: 88, h: 56, gap: 9, date: 13, price: 24 }, axis: 12, r: 4.5, line: [1.5, 2.5], inset: [8, 34] },
  share: { cls: "k-share", w: 500, h: 372, start: { w: 152, price: 38 }, tile: { w: 152, h: 100, gap: 14, date: 25, price: 46 }, axis: 23, r: 8, line: [3, 4.5], inset: [32, 66] },
};

const dayWords = (iso) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
/** A projection is a whole-dollar figure; it never prints cents it does not have. */
const wholeUsd = (v) => (Number.isInteger(v) ? `$${v.toLocaleString("en-US")}` : usd(v));

/**
 * The price of record sits under the dot it belongs to while every projection is still ahead. Once one has left
 * (`example.dated`), it takes that place in the row across the top, with no box because it is not a projection.
 */
export function analysisCardSvg(place, example = EXAMPLE) {
  const g = ANALYSIS_SIZES[place];
  const { dated } = example;
  const m = projectionChartModel({
    spot: SPOT, asOf: AS_OF, horizons: example.horizons, history: OUTLOOK_HISTORY, compact: place === "phone",
    frame: { width: g.w, height: g.h, padLeft: 6, padRight: 6, padTop: g.tile.h + 8, padBottom: dated ? 8 : g.axis + 8, insetLeft: g.inset[0], insetRight: g.inset[1] },
  });
  const horizonOf = (key) => example.horizons.find((h) => h.horizon === key);
  const axisY = g.h - g.axis * 0.3;
  const plotBottom = g.h - g.axis - 4;
  // The price of record and the close it is: the one figure the projected prices are read against.
  const closeDay = dayWords(OUTLOOK_HISTORY[OUTLOOK_HISTORY.length - 1].date);
  const now = `price $${SPOT.toLocaleString("en-US", { minimumFractionDigits: 2 })} · ${closeDay}`;
  const words = m.points.map((p) => `${dayWords(horizonOf(p.key).ends)}, ${wholeUsd(horizonOf(p.key).price)}`).join("; ");
  const label = dated
    ? `Daily closes to ${closeDay}, price ${usd(SPOT)}${words ? `, then our projection for ${TICKER}: ${words}` : ""}.`
    : `Daily closes to ${closeDay}, then our projection for ${TICKER}: ${words}.`;
  const startX = Math.max(m.origin.x, g.start.w / 2);
  const out = [
    `<svg class="k-chart ${g.cls}" viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">`,
    `<line class="k-spotline" x1="${m.padLeft}" y1="${f2(m.spotLine.y)}" x2="${m.width - m.padRight}" y2="${f2(m.spotLine.y)}"/>`,
    ...(dated
      ? [
          `<line class="k-today" x1="${f2(m.origin.x)}" y1="${g.tile.h}" x2="${f2(m.origin.x)}" y2="${f2(m.origin.y - g.r - 2)}"/>`,
          `<text class="k-now k-start" x="${f2(startX)}" y="${f2(g.tile.h * 0.33)}" text-anchor="middle" style="font-size:${g.tile.date}px">Price ${closeDay}</text>`,
          `<text class="k-hzv" x="${f2(startX)}" y="${f2(g.tile.h * 0.82)}" text-anchor="middle" style="font-size:${g.start.price}px">${usd(SPOT)}</text>`,
        ]
      : [
          `<line class="k-today" x1="${f2(m.origin.x)}" y1="${f2(m.origin.y)}" x2="${f2(m.origin.x)}" y2="${f2(plotBottom)}"/>`,
          `<text class="k-now" x="${m.padLeft}" y="${f2(axisY)}" style="font-size:${g.axis}px">${esc(now)}</text>`,
        ]),
    `<polyline class="k-hist" style="stroke-width:${g.line[0]}" points="${m.history.points.map((p) => `${f2(p.x)},${f2(p.y)}`).join(" ")}"/>`,
    `<line class="k-conn" x1="${f2(m.history.connector.from.x)}" y1="${f2(m.history.connector.from.y)}" x2="${f2(m.history.connector.to.x)}" y2="${f2(m.history.connector.to.y)}"/>`,
    ...m.segments.map((sg) => `<line class="k-seg" style="stroke-width:${g.line[1]}" x1="${f2(sg.from.x)}" y1="${f2(sg.from.y)}" x2="${f2(sg.to.x)}" y2="${f2(sg.to.y)}"/>`),
    `<circle class="k-origin" cx="${f2(m.origin.x)}" cy="${f2(m.origin.y)}" r="${g.r}"/>`,
  ];
  // Each tile sits over its own point. Near is only days out, so the row is nudged right until no two
  // touch, then pulled back inside the frame; every tile still spans the point it is joined to.
  const { w: tw, h: th, gap } = g.tile;
  const cx = m.points.map((p) => Math.max(p.x, tw / 2 + 1));
  for (let i = 1; i < cx.length; i += 1) cx[i] = Math.max(cx[i], cx[i - 1] + tw + gap);
  for (let i = cx.length - 1; i >= 0; i -= 1) cx[i] = Math.min(cx[i], i === cx.length - 1 ? g.w - 1 - tw / 2 : cx[i + 1] - tw - gap);
  for (const [i, p] of m.points.entries()) {
    const h = horizonOf(p.key);
    out.push(
      `<line class="k-lead" x1="${f2(p.x)}" y1="${th}" x2="${f2(p.x)}" y2="${f2(p.y - g.r - 2)}"/>`,
      `<circle class="k-point" cx="${f2(p.x)}" cy="${f2(p.y)}" r="${g.r}"/>`,
      `<rect class="k-tile" x="${f2(cx[i] - tw / 2)}" y="1" width="${tw}" height="${th - 1}" rx="${f2(th * 0.13)}"/>`,
      `<text class="k-hzk" x="${f2(cx[i])}" y="${f2(th * 0.33)}" text-anchor="middle" style="font-size:${g.tile.date}px">${dayWords(h.ends)}</text>`,
      `<text class="k-hzv" x="${f2(cx[i])}" y="${f2(th * 0.82)}" text-anchor="middle" style="font-size:${g.tile.price}px">${wholeUsd(h.price)}</text>`,
    );
  }
  out.push(`</svg>`);
  return out.join("");
}

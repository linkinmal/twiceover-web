/**
 * The hero deck's cards 1 and 5–7 drawings and the fixture behind them (stock-analyst-platform#4411,
 * #3046). The drawings' own geometry (viewBox sizes, scales, the shape of the marks) is the Designer's
 * signed-off build reference; every figure and date they state comes from `home-read.json` and is
 * checked against it, so a monthly refresh of the read changes no test.
 */
import { describe, expect, it } from "vitest";
import READ from "../data/home-read.json" with { type: "json" };
import { axisTick } from "./outlook-chart.mjs";
import { ANALYSIS_SIZES, analysisCardSvg, coneHalfWidthPct, coneSvg, earningsSvg, insidersSvg, skewSparkSvg } from "./hero-deck-svg.mjs";
import {
  BAND_CARDS,
  DECK_CLOSE_ISO,
  EARNINGS_AVERAGES,
  EARNINGS_HISTORY,
  HERO_OUTLOOK,
  INSIDERS,
  INSIDER_FIGURES,
  INSIDER_ROWS,
  OPTIONS_CARD,
  SPOT,
} from "./site-fixture.mjs";

const attr = (svg, tag, name) => [...svg.matchAll(new RegExp(`<${tag}\\b[^>]*\\b${name}="([^"]*)"`, "g"))].map((m) => m[1]);
const near = (got, want) => expect.soft(got).toBeCloseTo(want, 1);
const DAY = 86_400_000;
const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const upperDay = (iso) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("the fixture's derived figures", () => {
  it("states averages and counts that follow from the eight reports", () => {
    expect.soft(EARNINGS_HISTORY).toHaveLength(8);
    expect.soft(EARNINGS_HISTORY).toEqual(READ.earningsHistory.reports);
    expect.soft(EARNINGS_AVERAGES.move).toBe(`±${mean(READ.earningsHistory.reports.map((r) => Math.abs(r.moved))).toFixed(1)}%`);
    expect.soft(EARNINGS_AVERAGES.implied).toBe(`±${mean(READ.earningsHistory.reports.map((r) => r.implied)).toFixed(1)}%`);
    expect.soft(EARNINGS_AVERAGES.movedMore).toBe(READ.earningsHistory.reports.filter((r) => Math.abs(r.moved) > r.implied).length);
    // No beat or miss, and no date or month label: Benzinga's, and not on this site.
    expect.soft(Object.keys(EARNINGS_AVERAGES).sort()).toEqual(["count", "implied", "move", "movedMore"]);
    expect.soft(Object.keys(EARNINGS_HISTORY[0]).sort()).toEqual(["implied", "moved"]);
  });

  it("nets the insider trades to the figure the page already states", () => {
    expect.soft(INSIDERS.sells).toHaveLength(READ.insiders.sells.length);
    expect.soft(INSIDER_FIGURES.net).toBe(`−$${Math.abs(READ.insiders.netUsdM).toFixed(1)}M`);
    expect.soft(INSIDER_FIGURES.underPlan).toBe(`${READ.insiders.sells.filter((s) => s.plan).length} of ${READ.insiders.sells.length} sells`);
    const top = READ.insiders.sells.reduce((a, s) => (s.usdM > a.usdM ? s : a));
    expect.soft(INSIDER_FIGURES.largest).toMatchObject({ usd: top.usdM, date: top.date });
    // The Insiders band card further down the page says the same two things in words.
    expect.soft(JSON.stringify(BAND_CARDS.insiders)).toContain(INSIDER_FIGURES.net);
    expect.soft(JSON.stringify(BAND_CARDS.insiders)).toContain(INSIDER_FIGURES.underPlan);
  });

  it("keeps the three horizons the Outlook states, ending on the same dates", () => {
    expect.soft(OPTIONS_CARD.horizons.map((h) => h.pct)).toEqual(READ.options.cone.map((h) => h.pct));
    expect.soft(OPTIONS_CARD.horizons.map((h) => h.landing)).toEqual(HERO_OUTLOOK.horizons.map((h) => h.ends));
  });

  it("states no report date or short interest: those vendors' figures are not on this site", () => {
    expect.soft(OPTIONS_CARD).not.toHaveProperty("report");
    expect.soft(OPTIONS_CARD).not.toHaveProperty("shortInterest");
    expect.soft(coneSvg()).not.toMatch(/report/i);
  });
});

describe("the cone's √t curve", () => {
  const h = OPTIONS_CARD.horizons.map((x) => ({ ...x, days: days(DECK_CLOSE_ISO, x.landing) }));
  it("passes through each horizon's figure and widens with the square root of time before the first", () => {
    for (const x of h) near(coneHalfWidthPct(h, x.days), x.pct);
    expect.soft(coneHalfWidthPct(h, 0)).toBe(0);
    near(coneHalfWidthPct(h, h[0].days / 4), h[0].pct / 2); // √(1/4) = 1/2
  });
});

describe("card 5: the cone drawing", () => {
  const desk = coneSvg();
  const phone = coneSvg({ phone: true });

  it("draws the desktop twin on the artifact's frame, with a whisker at each horizon's day", () => {
    expect.soft(desk).toContain('viewBox="0 0 440 226"');
    const lines = attr(desk, "line", "x1").map(Number);
    const g = { x0: 104, xFar: 408 };
    const far = days(DECK_CLOSE_ISO, OPTIONS_CARD.horizons.at(-1).landing);
    for (const h of OPTIONS_CARD.horizons) {
      const want = g.x0 + (days(DECK_CLOSE_ISO, h.landing) * (g.xFar - g.x0)) / far;
      expect.soft(lines.some((x) => Math.abs(x - want) < 0.15), h.key).toBe(true);
    }
  });

  it("labels each horizon and tags today's price", () => {
    for (const h of OPTIONS_CARD.horizons) {
      for (const t of [`±${h.pct.toFixed(1)}%`, h.tick, upperDay(h.landing)]) expect.soft(desk, t).toContain(`>${t}</text>`);
    }
    for (const t of ["TODAY", upperDay(DECK_CLOSE_ISO), upperDay(READ.technicals.line[READ.technicals.line.length - 21][0]), `$${SPOT.toFixed(2)}`]) {
      expect.soft(desk, t).toContain(`>${t}</text>`);
    }
    expect.soft(desk).toContain(`aria-label="Price over the last month into today at $${SPOT.toFixed(2)}`);
  });

  it("draws the phone twin at its own size, aria-hidden, without the desktop's axis captions", () => {
    expect.soft(phone).toContain('viewBox="0 0 300 164"');
    expect.soft(phone).not.toContain(">TODAY<");
    expect.soft(attr(phone, "text", "font-size").map(Number).sort((a, b) => a - b)[0]).toBeGreaterThanOrEqual(10);
    expect.soft(attr(desk, "svg", "class")).toEqual(["hc hc--desk"]);
    expect.soft(attr(phone, "svg", "class")).toEqual(["hc hc--phone"]);
  });

  it("plots a month of the fixture's own closes into the close", () => {
    const pts = desk.match(/<polyline points="([^"]+)"/)[1].split(" ");
    expect.soft(pts).toHaveLength(21);
    expect.soft(pts[0]).toMatch(/^16\.0,/);
    expect.soft(pts[20].startsWith("104.0,")).toBe(true);
  });

  it("draws the five-session skew line over the sessions it holds, and leaves the empty slot empty", () => {
    const held = OPTIONS_CARD.skew.fiveSession.filter((v) => v !== null);
    expect.soft(OPTIONS_CARD.skew.fiveSession.at(-1)).toBeNull(); // no value for the last session
    const spark = skewSparkSvg();
    const pts = spark.match(/<polyline points="([^"]+)"/)[1].split(" ");
    expect.soft(pts).toHaveLength(held.length);
    // The dot sits on the last HELD session (x = 2 + 14 × its slot), never on the empty fifth slot.
    expect.soft(spark).toContain(`<circle cx="${(2 + 14 * (held.length - 1)).toFixed(1)}"`);
    expect.soft(spark).not.toContain("NaN");
    expect.soft(pts.at(-1).startsWith(`${(2 + 14 * (held.length - 1)).toFixed(1)},`)).toBe(true);
  });
});

describe("both twins name the chart", () => {
  it("gives the phone twin the desktop twin's role and label, since only one renders at a time", () => {
    const label = (svg) => svg.match(/role="img" aria-label="([^"]+)"/)?.[1];
    for (const draw of [coneSvg, earningsSvg, insidersSvg]) {
      expect.soft(label(draw({ phone: true })), draw.name).toBeTruthy();
      expect.soft(label(draw({ phone: true })), draw.name).toBe(label(draw()));
      expect.soft(draw({ phone: true }), draw.name).not.toContain("aria-hidden");
    }
    expect.soft(label(analysisCardSvg("phone"))).toBeTruthy();
    expect.soft(label(analysisCardSvg("phone"))).toBe(label(analysisCardSvg("desk")));
  });
});

describe("card 6: the earnings-history drawing", () => {
  it("draws eight implied-move bars and eight moved dots on the artifact's scale", () => {
    const svg = earningsSvg();
    expect.soft(svg).toContain('viewBox="0 0 440 220"');
    expect.soft(attr(svg, "rect", "height")).toHaveLength(8);
    // 9.2 px per percentage point: the first report's bar is its implied move, doubled, in pixels.
    expect.soft(Number(attr(svg, "rect", "height")[0])).toBeCloseTo(EARNINGS_HISTORY[0].implied * 9.2 * 2, 1);
    // Only the reports that moved more than implied carry a ring.
    expect.soft(svg.match(/r="8" fill="none"/g) ?? []).toHaveLength(EARNINGS_AVERAGES.movedMore);
    expect.soft(svg).toContain("It moved more than implied once.");
  });

  it("carries no month, year or report date: the axis states only its direction", () => {
    for (const svg of [earningsSvg(), earningsSvg({ phone: true })]) {
      expect.soft(svg).toContain(">oldest</text>");
      expect.soft(svg).toContain(">newest</text>");
      expect.soft(svg).not.toMatch(/>(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/);
      expect.soft(svg).not.toMatch(/’\d\d/);
    }
    expect.soft(earningsSvg({ phone: true })).toContain('viewBox="0 0 300 176"');
  });
});

describe("card 7: the insider timeline", () => {
  const desk = insidersSvg();
  const phone = insidersSvg({ phone: true });
  const rects = (svg) => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="(\d+)" height="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
  const n = READ.insiders.sells.length;

  it("hangs every sell below the line and draws nothing above it: the window holds no buy", () => {
    expect.soft(desk).toContain('viewBox="0 0 420 118"');
    expect.soft(READ.insiders.buys).toHaveLength(0);
    const d = rects(desk);
    expect.soft(d).toHaveLength(n);
    expect.soft(d.every(([, y]) => y === 31)).toBe(true);
    expect.soft(Math.max(...d.map((r) => r[3]))).toBeCloseTo(54, 1); // the largest sell is the tallest
    expect.soft(phone).toContain('viewBox="0 0 280 88"');
    const p = rects(phone);
    expect.soft(p).toHaveLength(n);
    expect.soft(Math.max(...p.map((r) => r[3]))).toBeCloseTo(56, 1);
  });

  it("places each sell at its own date inside the read's window", () => {
    const d = rects(desk);
    const span = days(READ.insiders.from, READ.insiders.to);
    const px = (396 - 12) / span;
    READ.insiders.sells.forEach((s, i) => {
      const centre = d[i][0] + 4.5;
      expect.soft(centre).toBeCloseTo(12 + 6 + days(READ.insiders.from, s.date) * px, 1);
    });
  });

  it("inks the discretionary sells in full and mutes the ones under a plan", () => {
    const plan = READ.insiders.sells.filter((s) => s.plan).length;
    expect.soft(desk.match(/fill="var\(--text\)"\/>/g) ?? []).toHaveLength(n - plan);
    expect.soft(desk.match(/fill-opacity="\.75"/g)).toHaveLength(plan);
  });

  it("labels only titles on the desktop twin, and none on the phone twin", () => {
    const { usd, title } = INSIDER_FIGURES.largest;
    expect.soft(desk).toContain(`>${title} −$${usd.toFixed(1)}M</text>`);
    expect.soft(phone).not.toContain(`${title} −$${usd.toFixed(1)}M</text>`);
    expect.soft(desk).not.toContain("+$");
    // The artifact's phone twin is aria-hidden; this site keeps the label (Designer asked, #4422).
    expect.soft(phone).toContain('role="img"');
    expect.soft(desk).toContain(`${READ.insiders.sells.length} sells and 0 buys`);
  });

  it("marks each month that starts inside the window", () => {
    const months = desk.match(/>(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)<\/text>/g) ?? [];
    expect.soft(months).toHaveLength(6);
    expect.soft(months.at(0)).toContain("Jul");
    expect.soft(months.at(-1)).toContain("Dec");
  });
});

describe("card 7: the By insider rows follow from the file", () => {
  it("states the three largest sellers by title, as the file does", () => {
    expect.soft(INSIDER_ROWS).toHaveLength(READ.insiders.byInsider.length);
    expect.soft(INSIDER_ROWS.map((r) => r.usd)).toEqual(READ.insiders.byInsider.map((r) => r.soldUsdM));
    expect.soft(INSIDER_ROWS.map((r) => r.pct)).toEqual(READ.insiders.byInsider.map((r) => (r.sharePct === null ? null : Number(r.sharePct))));
  });
  it("names no insider: the file holds titles only", () => {
    const text = JSON.stringify(READ.insiders);
    expect.soft(Object.keys(READ.insiders.byInsider[0]).sort()).toEqual(["sharePct", "soldUsdM", "title"]);
    expect.soft(Object.keys(READ.insiders.sells[0]).sort()).toEqual(["date", "plan", "usdM"]);
    expect.soft(text).not.toMatch(/"(name|insider|owner|reportingOwner)"/);
  });
});

describe("card 1: the Analysis drawing, a price and a date per horizon (#4746)", () => {
  const PLACES = Object.keys(ANALYSIS_SIZES);
  const drawn = Object.fromEntries(PLACES.map((place) => [place, analysisCardSvg(place)]));
  const pts = (svg, cls) => [...svg.matchAll(new RegExp(`<circle class="${cls}" cx="([\\d.]+)" cy="([\\d.]+)"`, "g"))].map((m) => [Number(m[1]), Number(m[2])]);
  const texts = (svg, cls) => [...svg.matchAll(new RegExp(`class="${cls}"[^>]*>([^<]+)<`, "g"))].map((m) => m[1]);
  const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const readDay = HERO_OUTLOOK.asOf.slice(0, 10);

  it("draws the three places at their own size, each with the history, the origin and three points", () => {
    expect.soft(PLACES).toEqual(["desk", "phone", "share"]);
    for (const place of PLACES) {
      const g = ANALYSIS_SIZES[place];
      expect.soft(drawn[place], place).toContain(`viewBox="0 0 ${g.w} ${g.h}"`);
      expect.soft(drawn[place], place).toContain(`class="k-chart ${g.cls}"`);
      expect.soft(pts(drawn[place], "k-origin"), place).toHaveLength(1);
      expect.soft(pts(drawn[place], "k-point"), place).toHaveLength(3);
      expect.soft(drawn[place].match(/<polyline class="k-hist"[^>]* points="([^"]+)"/)[1].split(" "), place).toHaveLength(21);
    }
  });

  it("spaces the three points by the real days to each horizon's end date", () => {
    for (const place of PLACES) {
      const [[ox]] = pts(drawn[place], "k-origin");
      const p = pts(drawn[place], "k-point").map(([x]) => x);
      const d = HERO_OUTLOOK.horizons.map((h) => days(readDay, h.ends));
      near((p[0] - ox) / (p[2] - ox), d[0] / d[2]);
      near((p[1] - ox) / (p[2] - ox), d[1] / d[2]);
    }
  });

  it("states each horizon's date and whole-dollar price in a tile over its own point, inside the frame and clear of its neighbour", () => {
    for (const place of PLACES) {
      const svg = drawn[place];
      const g = ANALYSIS_SIZES[place];
      const tiles = [...svg.matchAll(/<rect class="k-tile" x="([\d.]+)" y="[\d.]+" width="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const xs = pts(svg, "k-point").map(([x]) => x);
      expect.soft(tiles, place).toHaveLength(3);
      tiles.forEach(([x, tw], i) => {
        expect.soft(tw).toBe(g.tile.w);
        expect.soft(xs[i], `${place}: the point is under its own tile`).toBeGreaterThan(x);
        expect.soft(xs[i]).toBeLessThan(x + tw);
        expect.soft(x).toBeGreaterThanOrEqual(0);
        expect.soft(x + tw).toBeLessThanOrEqual(g.w);
        if (i > 0) expect.soft(x - (tiles[i - 1][0] + tiles[i - 1][1]), `${place}: tiles never touch`).toBeGreaterThanOrEqual(g.tile.gap - 0.1);
      });
      expect.soft(texts(svg, "k-hzk"), place).toEqual(HERO_OUTLOOK.horizons.map((h) => day(h.ends)));
      expect.soft(texts(svg, "k-hzv"), place).toEqual(HERO_OUTLOOK.horizons.map((h) => `$${h.price}`));
    }
  });

  it("states the price of record under the chart and the three projections in its label", () => {
    const close = READ.technicals.line[READ.technicals.line.length - 1][0];
    const words = HERO_OUTLOOK.horizons.map((h) => `${day(h.ends)}, $${h.price}`).join("; ");
    for (const place of PLACES) {
      expect.soft(texts(drawn[place], "k-now"), place).toEqual([`price $${SPOT.toFixed(2)} · ${day(close)}`]);
      expect.soft(drawn[place], place).toContain(`our projection for ${READ.ticker}: ${words}."`);
    }
  });
});

describe("a horizon's axis tick is its name, with the real end date beneath (the near horizon is 18 days out, not three weeks)", () => {
  it("reads 2 WKS / 3 MOS / 6 MOS over each horizon's own end date on the Options cone", () => {
    const ticks = HERO_OUTLOOK.horizons.map((h) => axisTick(h.horizon));
    expect.soft(ticks).toEqual(["2 WKS", "3 MOS", "6 MOS"]);
    expect.soft(OPTIONS_CARD.horizons.map((h) => h.tick)).toEqual(ticks);
    const cone = coneSvg();
    for (const t of ticks) expect.soft(cone).toContain(`>${t}</text>`);
    expect.soft(cone).not.toContain(">3 WKS<");
    for (const h of HERO_OUTLOOK.horizons) expect.soft(cone).toContain(`>${upperDay(h.ends)}</text>`);
  });
});

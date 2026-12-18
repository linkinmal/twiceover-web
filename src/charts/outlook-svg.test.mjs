/**
 * What the projection path chart is allowed to DRAW (stock-analyst-platform#2987). The geometry is
 * proven next door in `outlook-chart.test.mjs`; these are the rules about ink and text, each of which
 * is a stated commitment the render could quietly break without any arithmetic changing.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { projectionChartModel, tickForDays } from "./outlook-chart.mjs";
import { outlookPathSvgBody } from "./outlook-svg.mjs";
import { HERO_OUTLOOK, HORIZON_CARDS, OUTLOOK_HISTORY } from "./site-fixture.mjs";

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const upperDay = (iso) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const LABELS = Object.fromEntries(HORIZON_CARDS.map((c) => [c.key, c.label]));

function body(compact = false, horizons = HERO_OUTLOOK.horizons) {
  const m = projectionChartModel({ ...HERO_OUTLOOK, horizons, compact });
  return outlookPathSvgBody(m, { compact, horizons, labels: LABELS });
}

describe("the chart states no verdict", () => {
  it("carries no signal colour — the path and points take the accent surface only", () => {
    // A green or red path would read as a verdict on a page whose claim is "Depth, never a verdict".
    // The ink is bound in CSS, so this asserts the render names no colour of its own at all.
    const svg = body();
    expect.soft(svg).not.toMatch(/fill="#|stroke="#|fill="(red|green|rgb)/i);
    expect.soft(svg).not.toMatch(/signal|positive|negative/i);
  });

  it("binds every drawn element to a class, never an inline presentation attribute", () => {
    // A bare SVG presentation attribute loses to ambient page CSS, so the element renders — and
    // measures — in a font or colour nobody specified.
    const svg = body();
    expect.soft(svg).not.toMatch(/font-family=/);
    expect.soft(svg).not.toMatch(/font-size=/);
  });
});

describe("the price figure is not in the plot", () => {
  it("draws the reference LINE but states its price nowhere inside the SVG", () => {
    // The signed artifact's placement: the figure is a caption above the plot. On the dip shape the
    // path descends into the label's own band and the near dot lands on it — "furniture placed in
    // the data's own region", which no vertical offset solves.
    const svg = body();
    expect.soft(svg).toContain('class="k-spotline"');
    expect.soft(svg).not.toContain("price $");
    expect.soft(svg).not.toContain("184.52");
  });

  it("keeps the caption out of the compact render too, where the plot is tightest", () => {
    expect.soft(body(true)).not.toContain("price $");
  });
});

describe("no horizon price is rendered as chart text", () => {
  it("states each projection only inside a hover title, never as a drawn label", () => {
    const svg = body();
    // Every figure is stated as real text in the cards below; the tooltip is the only place the
    // chart itself names one, and it carries its attribution marker with it.
    for (const price of HERO_OUTLOOK.horizons.map((h) => h.price.toFixed(2))) {
      expect.soft(svg).toContain(`Our projection points to $${price}`);
    }
    expect.soft(svg).not.toContain("lands at");
    const withoutTitles = svg.replace(/<title>[\s\S]*?<\/title>/g, "");
    for (const price of HERO_OUTLOOK.horizons.map((h) => String(h.price))) {
      expect.soft(withoutTitles).not.toMatch(new RegExp(`>[^<]*${price}[^<]*<`));
    }
  });

  it("labels each horizon with its window and landing date", () => {
    const svg = body();
    for (const tick of ["TODAY", ...HERO_OUTLOOK.horizons.map((h) => tickForDays(daysBetween(HERO_OUTLOOK.asOf.slice(0, 10), h.ends)))]) expect.soft(svg).toContain(`>${tick}<`);
    for (const sub of [HERO_OUTLOOK.asOf.slice(0, 10), ...HERO_OUTLOOK.horizons.map((h) => h.ends)].map(upperDay)) expect.soft(svg).toContain(`>${sub}<`);
  });
});

describe("a degraded horizon", () => {
  it("draws a placeholder and no point, and bridges nothing", () => {
    const svg = body(false, [
      { horizon: "near", price: 178 },
      { horizon: "mid", price: null },
      { horizon: "far", price: 205 },
    ]);
    expect.soft(svg).toContain('class="k-dark"');
    expect.soft(svg.match(/class="k-seg"/g) ?? []).toHaveLength(1);
    expect.soft(svg.match(/class="k-point"/g) ?? []).toHaveLength(2);
  });
});

describe("both breakpoints are the component's own states", () => {
  it("renders the compact chart at its own geometry, not a scaled desktop one", () => {
    const desktop = body(false);
    const compact = body(true);
    expect.soft(desktop).not.toEqual(compact);
    // Point radius steps down with the state — a transform would have scaled it instead.
    expect.soft(desktop).toContain('r="5"');
    expect.soft(compact).toContain('r="4"');
  });

  it("is rendered at both states by the hero, with no transform between them", () => {
    // The one property a unit test on the builder cannot see: that the COMPONENT asks for both.
    const src = readFileSync(new URL("../components/OutlookPathChart.astro", import.meta.url), "utf8");
    expect.soft(src).toContain("compact: false");
    expect.soft(src).toContain("compact: true");
    expect.soft(src).not.toMatch(/transform:\s*scale/);
  });
});

describe("recent price history (#3959, read-components-outlook.md v3.68)", () => {
  const withHistory = (compact = false) => {
    const m = projectionChartModel({ ...HERO_OUTLOOK, history: OUTLOOK_HISTORY, compact });
    return outlookPathSvgBody(m, { compact, horizons: HERO_OUTLOOK.horizons, labels: LABELS });
  };
  const css = readFileSync(new URL("../styles/site.css", import.meta.url), "utf8");
  const rule = (sel) => css.match(new RegExp(`(?:^|\\n)${sel.replace(".", "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

  it("draws one polyline through every session, a connector, and one date label", () => {
    const svg = withHistory();
    const points = svg.match(/<polyline class="k-hist" points="([^"]+)"/)?.[1] ?? "";
    expect.soft(points.trim().split(/\s+/)).toHaveLength(21);
    expect.soft(svg.match(/class="k-conn"/g) ?? []).toHaveLength(1);
    expect.soft(svg.match(/class="k-hist-date"[^>]*>([^<]*)</)?.[1]).toBe(upperDay(OUTLOOK_HISTORY[0].date));
  });

  it("states no figure on or near the history — the one new label is a date", () => {
    const svg = withHistory();
    const texts = [...svg.replace(/<title>[\s\S]*?<\/title>/g, "").matchAll(/>([^<]+)</g)].map(([, t]) => t);
    expect(texts).toContain(upperDay(OUTLOOK_HISTORY[0].date));
    for (const t of texts) expect.soft(t, t).not.toMatch(/\$|\d+\.\d|%|\b(high|low|return)\b/i);
  });

  it("paints the history under the projection: before the path, the origin and the points", () => {
    const svg = withHistory();
    expect(svg.indexOf('class="k-hist"')).toBeGreaterThan(-1);
    expect(svg.indexOf('class="k-conn"')).toBeGreaterThan(-1);
    for (const later of ['class="k-seg"', 'class="k-origin"', 'class="k-point"']) {
      expect.soft(svg.indexOf('class="k-hist"')).toBeLessThan(svg.indexOf(later));
      expect.soft(svg.indexOf('class="k-conn"')).toBeLessThan(svg.indexOf(later));
    }
  });

  it("inks the history and connector in the origin's binding, never bronze", () => {
    // Bronze marks an Outlook horizon and nothing else; the history is real price.
    for (const sel of [".k-hist", ".k-conn"]) {
      expect.soft(rule(sel), sel).toContain("var(--accent-surface-on-surface)");
      expect.soft(rule(sel), sel).not.toMatch(/var\(--accent-surface-on-surface-muted\)/);
      expect.soft(rule(sel), sel).not.toContain("marker");
    }
    // The date label is muted like every other date on this axis (.k-sub) — not ink. PR #88's
    // Designer review: the tryout's own label (assets/outlook-history-tryouts-3930.html) is muted;
    // v3.68's prose conflated it with the ink line it sits under (doc correction tracked separately).
    expect.soft(rule(".k-hist-date")).toContain("var(--accent-surface-on-surface-muted)");
    expect.soft(rule(".k-hist-date")).not.toContain("marker");
    expect.soft(rule(".k-origin")).toContain("fill: var(--accent-surface-on-surface)");
    expect.soft(rule(".k-conn")).toMatch(/stroke-dasharray/);
    expect.soft(rule(".k-hist")).not.toMatch(/stroke-dasharray/);
  });

  it("sets the date label in the horizons' own type step, at both breakpoints", () => {
    expect.soft(rule(".k-hist-date")).toContain("font-family: var(--font-family-mono)");
    expect.soft(rule(".k-hist-date")).toContain("font-size: 8.5px");
    expect.soft(rule(".k-sub")).toContain("font-size: 8.5px");
    expect.soft(css).toMatch(/\.k-chart--phone \.k-sub,\s*\.k-chart--phone \.k-hist-date\s*\{\s*font-size: 7\.5px;/);
    // On the horizons' date baseline, which is what "the history's own baseline" shares.
    const y = (cls) => withHistory().match(new RegExp(`class="${cls}"[^>]*\\sy="([\\d.]+)"`))?.[1];
    expect.soft(y("k-hist-date")).toBe(String(190 - 8));
  });

  it("draws none of it when there is no history", () => {
    const svg = body();
    for (const cls of ["k-hist", "k-conn", "k-hist-date"]) expect.soft(svg).not.toContain(`class="${cls}"`);
  });

  it("is what the hero actually renders, at both states", () => {
    // OutlookPathChart.astro takes outlook/cards/history as props since stock-analyst-platform#3829
    // (the explainer pages reuse it for EXMP's Outlook), so the model call itself no longer names
    // HERO_OUTLOOK/OUTLOOK_HISTORY literally. What still has to be true is that the homepage's own
    // caller — OutlookBand.astro, the only one that renders no explicit `outlook` — wires the real
    // history through, and the component defaults `outlook`/`cards` to the homepage's own fixture.
    const chart = readFileSync(new URL("../components/OutlookPathChart.astro", import.meta.url), "utf8");
    const band = readFileSync(new URL("../components/OutlookBand.astro", import.meta.url), "utf8");
    expect.soft(chart).toMatch(/outlook = HERO_OUTLOOK,\s*cards = HORIZON_CARDS/);
    expect.soft(chart).toMatch(/projectionChartModel\(\{ \.\.\.outlook, history, compact \}\)/);
    expect.soft(band).toMatch(/<OutlookPathChart history=\{OUTLOOK_HISTORY\}\s*\/>/);
  });
});

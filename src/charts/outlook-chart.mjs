/**
 * outlook-chart — the Outlook projection path chart's scale math, ported from the product app so the
 * public site draws the real object rather than an impression of it (stock-analyst-platform#2987,
 * site-prelaunch.md §2 Hero; build reference `ai-team/design/assets/site-charts-hero-2026-08-30.html`
 * §3, Option A).
 *
 * **Upstream:** `twiceover-app` `apps/web/src/read/outlook-chart.ts` at `origin/main` 5d72e2c9, whose
 * own geometry is the signed `chart-forward-read-v13-2026-08-29.html` artifact's, literal: viewBox
 * 620×190 desktop / 300×150 compact, pads 12/12/22/34, points inset into the 0.06–0.94 band, and the
 * value domain padded by 0.18 of the plotted range (the app's deliberate generalization of the
 * artifact's scale-dependent ±6 literal).
 *
 * **Why a module and not markup.** The chart's honesty claim is arithmetic — horizon points map to the
 * x axis by REAL calendar distance, so two weeks occupies its real 7.7% of the six-month span and not
 * a third of it. A property stated as a proportion is proven by measuring the proportion, which is why
 * `outlook-chart.test.mjs` (ported alongside this file from the upstream suite) asserts 14/182
 * directly. Those ported tests are also the port's drift guard: this file is a hand-translation of TS
 * into the repo's own `.mjs`, and a transcription slip in the math fails a test rather than shipping.
 *
 * **Why `.mjs` and not `.ts`.** This repo has no `tsconfig.json`, no `typescript` dependency and no
 * type-check step in CI; every script, test and Worker file here is `.mjs`. A `.ts` island would be
 * un-checked decoration, so the types are dropped and their content moved into the assertions.
 *
 * The site draws one fixed read (`site-fixture.mjs`, from `src/data/home-read.json`), never a live figure.
 */

/** Fixed near → mid → far. Never wire or array order. */
export const HORIZON_ORDER = ["near", "mid", "far"];

/** Upstream `@twiceover/scoring-horizons` HORIZON_TRADING_DAYS (ADR 0320's single source). Carried
 *  here so the axis's calendar distances are DERIVED, exactly as the app derives them, rather than
 *  transcribed as 14/91/182 — a transcription cannot fail the proportionality test, a derivation can. */
const HORIZON_TRADING_DAYS = { near: 10, mid: 63, far: 126 };

const LANDING_MONTHS = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];

/** The inset band the points map into — an end label centered on x=1.0 clips the viewBox. */
const BAND_START = 0.06;
const BAND_END = 0.94;
/** Value-domain padding as a fraction of the plotted range, plus a floor as a fraction of the mid
 *  value so an all-identical set cannot divide by zero. */
const DOMAIN_PAD_RATIO = 0.18;
const DOMAIN_PAD_FLOOR_RATIO = 0.01;

/** "2 WEEKS" / "3 MONTHS" / "6 MONTHS" — under 21 trading days renders as weeks, at/above as months. */
function horizonScoredPointLabel(horizon) {
  const tradingDays = HORIZON_TRADING_DAYS[horizon];
  return tradingDays < 21
    ? `${Math.round(tradingDays / 5)} WEEKS`
    : `${Math.round(tradingDays / 21)} MONTHS`;
}

/** Calendar days, never trading days: trading days would put NEAR at 7.9% of the FAR span instead of
 *  the 7.7% the spec states and the signed artifact measures. A month is 365/12 floored, which
 *  reproduces the artifact's own literals exactly (near 14 / mid 91 / far 182). */
export function horizonCalendarDays(horizon) {
  const [count, unit] = horizonScoredPointLabel(horizon).split(" ");
  const n = Number(count);
  return unit === "WEEKS" ? n * 7 : Math.floor((n * 365) / 12);
}

/** "2 WKS" / "3 MOS" / "6 MOS" — the axis's abbreviated form of the card's own label, from the same
 *  source, so the two can never name different windows. */
export function tickForDays(days) {
  return days < 28 ? `${Math.round(days / 7)} WKS` : `${Math.round(days / 30.4)} MOS`;
}
export function axisTick(horizon) {
  return tickForDays(horizonCalendarDays(horizon));
}

function horizonLandingDate(asOf, horizon) {
  const d = new Date(asOf);
  d.setUTCDate(d.getUTCDate() + horizonCalendarDays(horizon));
  return d;
}

export function formatLandingDate(d) {
  return `${LANDING_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function money(v) {
  return `$${v.toFixed(2)}`;
}

const DAY_MS = 86_400_000;

/** Whole calendar days from the read's own date to `isoDate` — negative for a past session. Both ends
 *  are taken at UTC midnight, so the read's time of day cannot shift a close across a day. */
function daysFromAsOf(asOf, isoDate) {
  const a = new Date(asOf);
  const read = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - read) / DAY_MS);
}

/**
 * @param {{ spot: number, asOf: string, horizons: ReadonlyArray<{horizon: string, price: number|null}>,
 *           compact: boolean,
 *           frame?: { width: number, height: number, padLeft: number, padRight: number, padTop: number, padBottom: number, insetLeft?: number, insetRight?: number },
 *           history?: ReadonlyArray<{date: string, close: string}> | null }} input
 *   `frame` replaces the drawing box (the hero deck's own Outlook, v2.52 ruling 9, draws taller charts
 *   with a tile row under the plot); the scale math is unchanged, so the points keep their proportions. `insetLeft`/`insetRight` (px)
 *   replace the 0.06–0.94 band: the deck's tiles are wider than the points' margin and must stay in the box.
 *   `history` is the Technicals series' last sessions, oldest first (read-components-outlook.md v3.68,
 *   stock-analyst-platform#3959). Missing or empty draws the chart exactly as it was without it.
 */
export function projectionChartModel({ spot, asOf, horizons, compact, history, frame }) {
  const width = frame?.width ?? (compact ? 300 : 620);
  const height = frame?.height ?? (compact ? 150 : 190);
  // Flat 12 at both breakpoints. The compact widening to 16 existed only to clear a TODAY caption
  // right-aligned off the rule's left side; that caption centers on the rule now, which needs half
  // its width per side, and the widening was retired with it (read-components.md §7 v3.54).
  const padLeft = frame?.padLeft ?? 12;
  const padRight = frame?.padRight ?? 12;
  const padTop = frame?.padTop ?? 22;
  const padBottom = frame?.padBottom ?? 34;

  const byHorizon = new Map(horizons.map((h) => [h.horizon, h.price]));

  // The axis span is the FAR window, always — never the furthest surviving horizon. A dark MID must
  // not re-space NEAR and FAR, and a dark FAR must not stretch MID out to the right edge.
  // With history, the axis starts at its first session instead of at TODAY, still in true calendar
  // days end to end: the tryout's own geometry (assets/outlook-history-tryouts-3930.html), which
  // reduces to the history-less axis exactly when there is no history.
  const sessions = (history ?? []).map((s) => ({
    date: s.date,
    days: daysFromAsOf(asOf, s.date),
    close: Number(s.close),
  }));
  // A horizon that names the date it ends on (`ends`, ISO) sits at that date's real calendar distance
  // from the read; one that does not sits at the app's standard 14 / 91 / 182 days.
  const endsBy = new Map(horizons.filter((h) => h.ends).map((h) => [h.horizon, h.ends]));
  const daysOf = (horizon) => (endsBy.has(horizon) ? daysFromAsOf(asOf, endsBy.get(horizon)) : horizonCalendarDays(horizon));
  const startDays = sessions.length ? sessions[0].days : 0;
  const spanDays = daysOf("far") - startDays;

  // The closes widen the value domain; the price of record is NEVER appended to them — a gap between
  // the two is the connector's to show (consult 0989's build constraint).
  const plotted = [
    spot,
    ...HORIZON_ORDER.map((h) => byHorizon.get(h)).filter((p) => p != null),
    ...sessions.map((s) => s.close),
  ];
  const min = Math.min(...plotted);
  const max = Math.max(...plotted);
  const pad = Math.max(
    (max - min) * DOMAIN_PAD_RATIO,
    ((max + min) / 2) * DOMAIN_PAD_FLOOR_RATIO,
    Number.EPSILON,
  );
  const lo = min - pad;
  const hi = max + pad;

  const plotW = width - padLeft - padRight;
  const bandStart = frame?.insetLeft != null ? frame.insetLeft / plotW : BAND_START;
  const bandEnd = frame?.insetRight != null ? 1 - frame.insetRight / plotW : BAND_END;
  const x = (days) => padLeft + plotW * (bandStart + (bandEnd - bandStart) * ((days - startDays) / spanDays));
  const y = (v) => padTop + (height - padTop - padBottom) * (1 - (v - lo) / (hi - lo));

  // The origin's date is the READ's (`asOf`), never the last close's — they genuinely differ on a
  // weekend or holiday read, where the origin sits at day 0 while the reference line's PRICE is the
  // prior trading day's.
  const origin = {
    key: "origin",
    x: x(0),
    y: y(spot),
    axisLabel: { tick: "TODAY", sub: formatLandingDate(new Date(asOf)) },
  };

  // A horizon the input does not list is not part of the drawing: no mark, and the line joins its
  // neighbours (the home page's example, once a projection's date has arrived: stock-analyst-platform#4746).
  // One listed with a null price is withheld: it breaks the chain and gets a placeholder mark at its real
  // calendar position.
  const listed = HORIZON_ORDER.filter((h) => byHorizon.has(h));
  const points = [];
  const darkMarks = [];
  for (const horizon of listed) {
    const price = byHorizon.get(horizon) ?? null;
    const days = daysOf(horizon);
    if (price === null) {
      darkMarks.push({ horizon, x: x(days) });
      continue;
    }
    points.push({
      key: horizon,
      x: x(days),
      y: y(price),
      axisLabel: {
        tick: axisTick(horizon),
        sub: endsBy.has(horizon) ? formatLandingDate(new Date(`${endsBy.get(horizon)}T00:00:00Z`)) : formatLandingDate(horizonLandingDate(asOf, horizon)),
      },
    });
  }

  // Segments join CONSECUTIVE surviving points only. A dark horizon breaks the chain rather than
  // being bridged over: a line drawn straight from NEAR to FAR across a dark MID would assert a path
  // through a projection the box just said it doesn't have.
  // A dark horizon leaves a HOLE in this chain rather than being skipped — `points` never contains
  // one, so the lookup yields `undefined` and the pair test below drops both segments that touch it.
  const chain = [origin, ...listed.map((h) => points.find((p) => p.key === h))];
  const segments = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const from = chain[i];
    const to = chain[i + 1];
    if (from && to) segments.push({ from, to });
  }

  // Each close at its own date, never its index. The one label is the first session's date — no
  // return, high, low or start price is derived anywhere (Architect trip-wire (b), consult 0989).
  let historyModel = null;
  if (sessions.length) {
    const hPoints = sessions.map((s) => ({ x: x(s.days), y: y(s.close) }));
    historyModel = {
      points: hPoints,
      connector: { from: hPoints[hPoints.length - 1], to: { x: origin.x, y: origin.y } },
      startLabel: { x: hPoints[0].x, text: formatLandingDate(new Date(`${sessions[0].date}T00:00:00Z`)) },
    };
  }

  return {
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    origin,
    points,
    segments,
    // The label the site renders as a CAPTION ABOVE THE PLOT, never as SVG text inside it — see
    // `OutlookPathChart.astro`. The model states the figure; placement is the component's.
    spotLine: { y: y(spot), label: `price ${money(spot)}` },
    darkMarks,
    history: historyModel,
    pointFor: (horizon) => points.find((p) => p.key === horizon),
  };
}

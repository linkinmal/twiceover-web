/**
 * The product pictures above the fold (site-prelaunch.md v2.54, stock-analyst-platform#4498; build
 * reference ai-team/design/assets/above-fold-pictures-4498-2026-10-24/, the artifact is what was signed
 * off). The Large options trades chart: a string builder, like `macro-board-svg.mjs` beside it, fed the made-up
 * EXMP family (`exmp-fixture.mjs`). A card asks for the width it renders at, so the type draws at size.
 */
import { EXMP_LARGE_TRADES } from "./exmp-fixture.mjs";

/** The Large options trades stat line: the five sessions' premium and the calls and puts shares. */
export function largeTradesSummary(sessions = EXMP_LARGE_TRADES) {
  const calls = sessions.reduce((s, x) => s + x.calls, 0);
  const puts = sessions.reduce((s, x) => s + x.puts, 0);
  const callsPct = Math.round((calls / (calls + puts)) * 100);
  return { total: `$${(calls + puts).toFixed(1)}M`, callsPct, putsPct: 100 - callsPct };
}

/**
 * The five-session chart at `width` (read-components §4l): calls above the line and puts below, each bar's
 * height by the square root of its premium, every bar labelled with its figure, no direction wording.
 */
export function largeTradesSvg(width, sessions = EXMP_LARGE_TRADES) {
  // Below 240 the "calls" and "puts" words sit inside the chart's corners, so the bars get the width.
  const W = width, left = width < 240 ? 0 : 40, maxH = 40, base = 58;
  const step = (W - left) / sessions.length;
  const bw = Math.min(26, step * 0.62);
  const max = Math.sqrt(Math.max(...sessions.flatMap((s) => [s.calls, s.puts])));
  const m = (v) => `$${v.toFixed(1)}M`;
  const label =
    "Premium in large trades by session, calls above the line and puts below: " +
    sessions.map((s) => `${s.label} calls ${m(s.calls)} puts ${m(s.puts)}`).join("; ") + ".";
  const bars = sessions.map((s, k) => {
    const x = left + k * step + (step - bw) / 2, cx = x + bw / 2;
    const ch = (Math.sqrt(s.calls) / max) * maxH, ph = (Math.sqrt(s.puts) / max) * maxH;
    const now = s.label === "today" ? " pic-trades__cap--now" : "";
    return (
      `<rect class="pic-trades__calls" x="${x.toFixed(1)}" y="${(base - 1 - ch).toFixed(1)}" width="${bw.toFixed(1)}" height="${ch.toFixed(1)}" rx="2"/>` +
      `<rect class="pic-trades__puts" x="${x.toFixed(1)}" y="${base + 1}" width="${bw.toFixed(1)}" height="${ph.toFixed(1)}" rx="2"/>` +
      `<text class="pic-trades__fig" x="${cx.toFixed(1)}" y="${(base - 4 - ch).toFixed(1)}" text-anchor="middle">${m(s.calls)}</text>` +
      `<text class="pic-trades__fig" x="${cx.toFixed(1)}" y="${(base + 11 + ph).toFixed(1)}" text-anchor="middle">${m(s.puts)}</text>` +
      `<text class="pic-trades__cap${now}" x="${cx.toFixed(1)}" y="122" text-anchor="middle">${s.label}</text>`
    );
  });
  return (
    `<svg class="pic-trades" viewBox="0 0 ${W} 124" role="img" aria-label="${label}">` +
    `<line class="pic-trades__axis" x1="0" y1="${base}" x2="${W}" y2="${base}"/>` +
    `<text class="pic-trades__side" x="0" y="10">calls</text><text class="pic-trades__side" x="0" y="108">puts</text>` +
    bars.join("") +
    `</svg>`
  );
}

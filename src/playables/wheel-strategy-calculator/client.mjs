/**
 * Block script for the "Wheel strategy calculator" (ADR 1088 Decision 1, ADR 1090 Decision 8). Bundled to
 * public/js/blog-wheel-strategy-calculator.js. It reads the page's own chips and typed boxes, runs the shared math
 * (wheel.mjs) and writes the same sentences and waterfall the build printed (wheel-view.mjs) back into the page. A bad
 * entry marks its own box and the page keeps the last good result. Nothing is sent, stored or read from the address.
 */
import { EXAMPLE, FIELDS_FOR, PATHS, readWheel } from "./wheel.mjs";
import { BAD_NUMBER } from "../_kit/number-input.mjs";
import { breakEvenHtml, callNoteHtml, cashHtml, headlineHtml, pathHtml, resultHtml, waterfallLabel, waterfallSvg, whyHtml } from "./wheel-view.mjs";

const BOXES = [
  ["wh-kp", "putStrike"],
  ["wh-pp", "putPremium"],
  ["wh-np", "puts"],
  ["wh-kc", "callStrike"],
  ["wh-pc", "callPremium"],
  ["wh-nc", "calls"],
  ["wh-s", "stockEnd"],
];
/** Step 1 says the same when a path switch lands on a bad box, so the pressed chip never sits over a stale result unremarked. */
export const BAD_NUMBER_TOP = "A number in Step 2 is out of range for this path. The figures below are the last ones that worked.";
const shown = (key) => (key === "puts" || key === "calls" ? String(EXAMPLE[key]) : EXAMPLE[key].toFixed(2));

/** @param {Element} root the [data-wheel] element */
export function init(root) {
  const q = (s) => root.querySelector(s);
  const el = (id) => root.querySelector("#" + id);
  const svg = q("[data-wf]");
  if (!svg || BOXES.some(([id]) => !el(id))) return null;

  let path = EXAMPLE.path;
  let last = null;

  root.querySelectorAll("[data-js]").forEach((n) => (n.hidden = false));
  root.querySelectorAll("[data-nojs]").forEach((n) => (n.hidden = true));

  function render(r) {
    q("[data-path]").innerHTML = pathHtml(r);
    q("[data-head]").innerHTML = headlineHtml(r);
    q("[data-res]").innerHTML = resultHtml(r);
    q("[data-why]").innerHTML = whyHtml(r);
    q("[data-cash]").innerHTML = cashHtml(r);
    const be = breakEvenHtml(r);
    const beEl = q("[data-be]");
    beEl.innerHTML = be;
    beEl.hidden = !be;
    const note = callNoteHtml(r);
    const noteEl = q("[data-note]");
    noteEl.innerHTML = note;
    noteEl.hidden = !note;
    const W = Math.max(260, Math.round(svg.clientWidth || (svg.parentNode && svg.parentNode.clientWidth) || 600));
    svg.setAttribute("viewBox", `0 0 ${W} 270`);
    svg.innerHTML = waterfallSvg(r, W);
    svg.setAttribute("aria-label", waterfallLabel(r));
  }

  function run() {
    const used = FIELDS_FOR[path];
    const texts = {};
    for (const [id, key] of BOXES) texts[key] = el(id).value;
    const r = readWheel(path, texts);
    const errors = r.ok ? {} : r.errors;
    for (const [id, key] of BOXES) {
      const row = q(`[data-row=${key}]`);
      if (row) row.hidden = !used.includes(key);
      const bad = Boolean(errors[key]);
      el(id).setAttribute("aria-invalid", String(bad));
      const note = el(id + "-x");
      note.hidden = !bad;
      note.textContent = bad ? errors[key] : "";
    }
    q("[data-bad]").textContent = r.ok ? "" : BAD_NUMBER;
    const top = q("[data-bad-top]");
    if (top) top.textContent = r.ok ? "" : BAD_NUMBER_TOP;
    root.querySelectorAll(".chip[data-path-id]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pathId === path)));
    if (!r.ok) return;
    last = r;
    render(r);
  }

  root.addEventListener("input", (e) => e.target.matches && e.target.matches("input") && run());
  root.addEventListener("click", (e) => {
    const t = e.target.closest ? e.target : null;
    if (!t) return;
    const chip = t.closest(".chip[data-path-id]");
    if (chip && PATHS.some((p) => p.id === chip.dataset.pathId)) {
      path = chip.dataset.pathId;
      return run();
    }
    if (t.closest("[data-reset]")) {
      for (const [id, key] of BOXES) el(id).value = shown(key);
      return run();
    }
  });

  run();
  return { result: () => last, path: () => path };
}

if (typeof document !== "undefined") {
  for (const root of document.querySelectorAll("[data-wheel]")) init(root);
}

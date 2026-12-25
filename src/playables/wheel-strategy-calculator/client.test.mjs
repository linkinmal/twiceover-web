// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { BAD_NUMBER_TOP, init } from "./client.mjs";
import { EXAMPLE, MESSAGES, runWheel } from "./wheel.mjs";
import { headlineHtml, pathHtml, resultHtml, resultLine, waterfallSvg, whyHtml, cashHtml, breakEvenHtml } from "./wheel-view.mjs";
import { BAD_NUMBER, rowHtml } from "../_kit/number-input.mjs";

const ROWS = [
  ["wh-kp", "putStrike", "50.00"],
  ["wh-pp", "putPremium", "1.00"],
  ["wh-np", "puts", "3"],
  ["wh-kc", "callStrike", "51.00"],
  ["wh-pc", "callPremium", "0.75"],
  ["wh-nc", "calls", "4"],
  ["wh-s", "stockEnd", "45.00"],
];

// The served markup, reduced to what the script touches: the opening example the build printed.
function served() {
  const r = runWheel(EXAMPLE);
  const rows = ROWS.map(([id, key, v]) => rowHtml(id, key, v, "").replace('<div class="trow"', `<div class="trow" data-row="${key}"`)).join("");
  document.body.innerHTML = `<div data-wheel>
    <p data-nojs>The example</p>
    <div data-js hidden>
      <button class="chip" data-path-id="never" aria-pressed="false">Never assigned</button>
      <button class="chip" data-path-id="called" aria-pressed="false">Called away</button>
      <button class="chip" data-path-id="holding" aria-pressed="true">Holding</button>
    </div>
    <p data-bad-top></p><p data-path>${pathHtml(r)}</p><p data-head>${headlineHtml(r)}</p><p data-res>${resultHtml(r)}</p>
    <svg data-wf viewBox="0 0 600 270">${waterfallSvg(r)}</svg>
    <p data-why>${whyHtml(r)}</p><p data-cash>${cashHtml(r)}</p><p data-be>${breakEvenHtml(r)}</p><p data-note hidden></p>
    <section data-js hidden><div data-in>${rows}</div><p data-bad></p><button data-reset>Back to the example</button></section>
  </div>`;
  return document.querySelector("[data-wheel]");
}
const $ = (s) => document.querySelector(s);
const type = (id, v) => {
  $("#" + id).value = v;
  $("#" + id).dispatchEvent(new Event("input", { bubbles: true }));
};
const click = (s) => $(s).dispatchEvent(new MouseEvent("click", { bubbles: true }));
const res = () => $("[data-res]").textContent.replace(/\u2060/g, "");

describe("the wheel block script", () => {
  let api;
  beforeEach(() => {
    api = init(served());
  });

  it("shows the controls, hides the script-off label, and prints the opening result unchanged", () => {
    expect($("[data-js]").hidden).toBe(false);
    expect($("[data-nojs]").hidden).toBe(true);
    expect(res()).toBe(resultLine(runWheel(EXAMPLE)));
    expect($("[data-be]").hidden).toBe(false);
  });

  it("a chip switches the path, keeps the numbers, and shows only that path's boxes", () => {
    click('[data-path-id="never"]');
    expect(api.path()).toBe("never");
    expect(res()).toBe("Premium collected: $300 over 3 cycles. Stock result: $0. Net: +$300, on your inputs.");
    expect($('[data-path-id="never"]').getAttribute("aria-pressed")).toBe("true");
    expect($('[data-path-id="holding"]').getAttribute("aria-pressed")).toBe("false");
    expect($("[data-row=callStrike]").hidden).toBe(true);
    expect($("[data-row=stockEnd]").hidden).toBe(true);
    expect($("[data-be]").hidden).toBe(true);
    click('[data-path-id="called"]');
    expect(res()).toBe("Premium collected: $600 over 7 cycles. Stock result: +$100. Net: +$700, on your inputs.");
    expect($("[data-row=callStrike]").hidden).toBe(false);
    expect($("[data-row=stockEnd]").hidden).toBe(true);
  });

  it("typing recomputes the result, the why and the waterfall", () => {
    type("wh-s", "41");
    expect(res()).toBe("Premium collected: $600 over 7 cycles. Stock result: −$900. Net: −$300, on your inputs.");
    expect($("[data-why]").textContent).toContain("bigger than all the premium together");
    expect($("[data-wf]").innerHTML).toContain("−$900");
  });

  it("a bad box is marked on its own and the last good result stays", () => {
    type("wh-s", "41");
    type("wh-pp", "50");
    expect($("#wh-pp").getAttribute("aria-invalid")).toBe("true");
    expect($("#wh-pp-x").textContent).toBe(MESSAGES.putPremium);
    expect($("#wh-pp-x").hidden).toBe(false);
    expect($("#wh-kp").getAttribute("aria-invalid")).toBe("false");
    expect($("[data-bad]").textContent).toBe(BAD_NUMBER);
    expect(res()).toContain("Net: −$300");
    type("wh-pp", "1");
    expect($("[data-bad]").textContent).toBe("");
    expect($("#wh-pp-x").hidden).toBe(true);
  });

  it("a path switch onto a bad box says so in Step 1 and keeps the last good result", () => {
    type("wh-s", "abc");
    click('[data-path-id="never"]');
    expect($("[data-bad-top]").textContent).toBe("");
    click('[data-path-id="holding"]');
    expect($("[data-bad-top]").textContent).toBe(BAD_NUMBER_TOP);
    expect(res()).toContain("Net: +$300");
    type("wh-s", "45");
    expect($("[data-bad-top]").textContent).toBe("");
  });

  it("a stock price above the call strike on Holding shows the note, and it goes away below it", () => {
    type("wh-s", "60");
    expect($("[data-note]").hidden).toBe(false);
    expect($("[data-note]").textContent).toContain("a $51.00 call would be exercised");
    click('[data-path-id="called"]');
    expect($("[data-note]").hidden).toBe(true);
    click('[data-path-id="holding"]');
    type("wh-s", "50");
    expect($("[data-note]").hidden).toBe(true);
  });

  it("takes a strike typed with its comma, and the box keeps what was typed (#4368)", () => {
    type("wh-kp", "1,250");
    expect($("#wh-kp").getAttribute("aria-invalid")).toBe("false");
    expect($("#wh-kp").value).toBe("1,250");
    expect($("[data-cash]").textContent).toContain("$125,000");
  });

  it("junk in a box the path does not use never blocks it", () => {
    type("wh-s", "abc");
    expect($("[data-bad]").textContent).toBe(BAD_NUMBER);
    click('[data-path-id="called"]');
    expect($("[data-bad]").textContent).toBe("");
    expect($("#wh-s").getAttribute("aria-invalid")).toBe("false");
    expect(res()).toContain("Net: +$700");
  });

  it("Back to the example restores every number and keeps the path", () => {
    click('[data-path-id="called"]');
    type("wh-kp", "80");
    type("wh-nc", "1");
    click("[data-reset]");
    expect(ROWS.map(([id]) => $("#" + id).value)).toEqual(ROWS.map(([, , v]) => v));
    expect(api.path()).toBe("called");
    expect(res()).toContain("Net: +$700");
  });

  it("sends, stores and reads nothing outside the page", () => {
    const src = init.toString();
    expect(src).not.toMatch(/fetch|localStorage|sessionStorage|location|cookie|clipboard|navigator/);
  });
});

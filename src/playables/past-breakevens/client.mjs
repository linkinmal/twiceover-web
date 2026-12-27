/**
 * Block script for "Has it moved past your breakevens after earnings?" (ADR 1088 Decision 1, ADR 1090 Decision 8). Bundled to
 * public/js/blog-past-breakevens.js. It reads the page's own pickers and boxes, asks the shared count and prints the
 * same figure the build printed (view.mjs). The moves are read from the page and are not compiled in: the bundle's
 * first load is what counts a browser, and new bytes would count each one again. Nothing is sent, stored or read from
 * the address.
 */
import { countPastMoves } from "../../report-count/count.mjs";
import { nyDate } from "../../analysis/time.mjs";
import { BOXES, TRADES, readForm } from "./form.mjs";
import { MADE_UP, figureHtml } from "./view.mjs";

/** Typing has stopped: a box half typed is not called wrong, and a screen reader hears one sentence, not one a key. */
export const SETTLE_MS = 500;

/** @param {Element} root the [data-past] element @param {{ now?: () => Date }} [clock] */
export function init(root, { now = () => new Date() } = {}) {
  const q = (s) => root.querySelector(s);
  const input = (name) => q(`#pb-${name}`);
  const stocks = JSON.parse(root.dataset.stocks);
  const { asof: asOf } = root.dataset;
  const picker = q("#pb-stock");
  const kindPicker = q("#pb-kind");
  const out = q("[data-out]");
  const today = () => nyDate(now());
  let timer = 0;
  // The example's price is made up, so every figure drawn on it says so, until the reader types one or picks a stock.
  let priceIsOurs = true;
  let dateIsOurs = true;

  // A browser may bring a reload's boxes back as they were left, under the opening example's figure.
  for (const name of BOXES) input(name).value = input(name).defaultValue;
  for (const select of [picker, kindPicker]) for (const o of select.options) o.selected = o.defaultSelected;
  input("expires").min = today();
  root.querySelectorAll("[data-js]").forEach((n) => (n.hidden = false));

  // The figure as it stood when typing last stopped on a good trade, or on none: 45, on the way to 450, is not one.
  let settled = out.innerHTML;

  const stock = () => stocks.find((s) => s.symbol === picker.value);
  const read = () => readForm({ kind: kindPicker.value, ...Object.fromEntries(BOXES.map((name) => [name, input(name).value])) }, { stock: stock(), today: today() });

  function mark(name, message = "") {
    input(name).closest(".pb-f").classList.toggle("bad", Boolean(message));
    input(name).setAttribute("aria-invalid", String(Boolean(message)));
    q(`#pb-${name}-x`).textContent = message;
  }

  function show(line, words) {
    q(line).textContent = words;
    q(line).hidden = !words;
  }

  /** Redraws from the boxes. The messages of boxes now good go at once; new ones wait until typing stops. */
  function update() {
    const { messages, trade, result } = read();
    for (const name of BOXES) if (!messages[name]) mark(name);
    if (result) out.innerHTML = figureHtml(result, { trade, today: today(), asOf, mark: priceIsOurs ? MADE_UP.price : "" });
    show("[data-ours]", priceIsOurs ? `$${input("price").value} is a price we made up. Type ${picker.value}'s current price.` : "");
    show("[data-hint]", result?.hint ?? "");
    clearTimeout(timer);
    timer = setTimeout(settle, SETTLE_MS);
  }
  function settle() {
    const { messages, result } = read();
    for (const name of BOXES) mark(name, messages[name]);
    if (result) settled = out.innerHTML;
    else if (out.innerHTML !== settled) out.innerHTML = settled;
    const said = [...out.querySelectorAll(".pb-trade b, .pb-lead-line, .pb-then, .pb-note")].map((n) => n.textContent).join(" ");
    const say = q("[data-say]");
    if (say.textContent !== said) say.textContent = said;
    // The question under the boxes is on screen at every key. It is said once, with the answer it is asked of.
    const asked = q("[data-asked]");
    const question = result?.hint ?? "";
    if (asked.textContent !== question) asked.textContent = question;
    // On a phone the figure is above the boxes and out of sight while the reader types, so the answer is said here too.
    // Only for the trade the boxes hold now: the figure names the trade it counts, and this line does not.
    say.classList.toggle("vh", !result);
  }
  /** After a pick: nothing of the last trade stays, and nothing of ours. */
  function empty(names) {
    for (const name of names) input(name).value = "";
    priceIsOurs = false;
    out.innerHTML = figureHtml(countPastMoves({ stock: stock(), today: today() }), { today: today(), asOf });
    settled = out.innerHTML;
    update();
  }

  picker.addEventListener("change", () => empty(BOXES));
  kindPicker.addEventListener("change", () => {
    const words = TRADES[kindPicker.value];
    q("label[for=pb-k1]").textContent = words.strikes[0];
    q("label[for=pb-k2]").textContent = words.strikes[1] ?? "";
    q("[data-f=k2]").hidden = words.strikes.length < 2;
    q("label[for=pb-net]").textContent = words.net;
    q("[data-help]").textContent = words.help;
    q("[data-help]").hidden = !words.help;
    // On our price nothing of the example stays: 50.00 is never taken for the stock's. A date the reader set is theirs.
    empty(["k1", "k2", "net", ...(priceIsOurs ? ["price"] : []), ...(priceIsOurs && dateIsOurs ? ["expires"] : [])]);
  });
  for (const name of BOXES)
    input(name).addEventListener("input", () => {
      if (name === "price") priceIsOurs = false;
      if (name === "expires") dateIsOurs = false;
      update();
    });
  root.addEventListener("click", (e) => {
    if (!e.target.closest?.("[data-change]")) return;
    e.preventDefault();
    input("price").focus({ preventScroll: true });
    q("#pb-numbers").scrollIntoView({ block: "start" });
  });
}

if (typeof document !== "undefined") for (const root of document.querySelectorAll("[data-past]")) init(root);

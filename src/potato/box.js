/**
 * The stock box on twiceover.io/potato (stock-analyst-platform#4776): the home page's box and typeahead, and two
 * things more, both for a viewer who does not know symbols.
 *
 *   - A company's name with the list open is not sent. "Tesla" is the symbol TESLA to the app, which answers that it
 *     does not cover it. The list stays open and the line under the box says to tap the stock.
 *   - An empty press is not sent. The cursor goes to the box and the line gives one symbol that works.
 *
 * Names people type that the listed name does not hold ("google", "facebook") come from the blog search's list, so
 * they find their stock here too. Before the index has loaded, or when it finds nothing, the text is sent as typed.
 * With this script absent the form is the plain GET it is in the page.
 */
import { ALIASES } from "../blog/search/aliases.mjs";
import { createSymbolCombobox } from "../typeahead/ticker-typeahead.js";
import { MAX_SUGGESTIONS, matchSymbols } from "../typeahead/symbol-suggestions";

export const SAY = Object.freeze({ empty: "Type a stock first. NVDA works.", choose: "Tap your stock in the list." });

/** The typeahead's own suggestions, with the stock a known other name means put first. */
export function suggest(value, index) {
  const found = matchSymbols(value, index);
  const name = value.trim().toLowerCase();
  const symbol = ALIASES.find(([alias]) => alias === name)?.[1];
  const row = symbol && index.find(([s]) => s === symbol);
  if (!row) return found;
  const entries = [row, ...found.entries.filter(([s]) => s !== symbol)].slice(0, MAX_SUGGESTIONS);
  return { entries, symbolMatchCount: 0 };
}

/** Wire the box, its line and the way back to it. Returns the control, or null where there is no box. */
export function mountPotatoBox(doc = document, { loadIndex } = {}) {
  const form = doc.getElementById("entry-form");
  const input = doc.getElementById("entry-ticker");
  const line = doc.querySelector(".pt-say");
  const control = createSymbolCombobox({ input, suggest, ...(loadIndex && { loadIndex }) });
  if (!form || !line || !control) return null;

  const say = (text) => {
    if (line.textContent !== text) line.textContent = text;
  };

  form.addEventListener("submit", (event) => {
    const answer = control.pressed();
    if (answer === "send") return;
    event.preventDefault();
    say(SAY[answer]);
    input.focus();
    if (answer === "choose") control.open();
  });

  // Gone at the next key, however it reaches the field, and once a stock is tapped.
  for (const type of ["keydown", "input"]) input.addEventListener(type, () => say(""));
  form.addEventListener("click", (event) => {
    if (event.target.closest?.('[role="option"]')) say("");
  });

  // The way back: the cursor in the box, inside the tap itself, or a phone does not open its keyboard.
  doc.querySelector(".pt-again")?.addEventListener("click", (event) => {
    event.preventDefault();
    input.focus({ preventScroll: true });
    doc.querySelector(".pt-sign").scrollIntoView({ block: "start" });
  });

  return control;
}

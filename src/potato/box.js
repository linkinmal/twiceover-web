/**
 * The stock box on twiceover.io/potato (stock-analyst-platform#4776): the home page's box and typeahead, and two
 * things more, both for a viewer who does not know symbols.
 *
 *   - A company's name with the list open is not sent. "Tesla" is the symbol TESLA to the app, which answers that it
 *     does not cover it. The list stays open and the line under the box says what to do.
 *   - An empty press is not sent. The cursor goes to the box and the line gives one symbol that works.
 *
 * Names people type that the listed name does not hold ("google", "facebook") come from the blog search's list, so
 * they find their stock here too. So do names the shared matcher does not open on, because they are not one word of
 * letters ("Home Depot", "McDonald's", "3M"), and names it buries ("Intel"). The "$" of "$NVDA" is left off. Before the index has loaded, or when it
 * finds nothing, the text is sent as typed.
 * With this script absent the form is the plain GET it is in the page.
 */
import { ALIASES } from "../blog/search/aliases.mjs";
import { createSymbolCombobox } from "../typeahead/ticker-typeahead.js";
import { MAX_SUGGESTIONS, matchSymbols } from "../typeahead/symbol-suggestions";

export const SAY = Object.freeze({ empty: "Type a stock first. NVDA works.", choose: "Tap your stock, or type its symbol." });

/** What was typed, without the "$" some put before a symbol. */
const bare = (value) => value.trim().replace(/^\$/, "");

/** A name as compared: letters and digits alone, with no "the" or "and". The listed names space theirs in any way ("O REILLY"). */
const plain = (name) => name.toLowerCase().replace(/\b(?:the|and)\b/g, "").replace(/[^a-z0-9]/g, "");

/** Each index's stocks with their names as compared, shortest first. Made once: there are close to ten thousand. */
const prepared = new WeakMap();
const byName = (index) => {
  if (!prepared.has(index)) prepared.set(index, index.map((row) => ({ row, name: plain(row[1]) })).sort((a, b) => a.name.length - b.name.length));
  return prepared.get(index);
};

/**
 * What the list offers. A symbol typed whole keeps the shared matcher's order. For anything else the stock a known
 * other name means comes first, then companies whose name starts with the text, shortest first, then the matcher's
 * own: by symbol alone "Intel" lists eight stocks and not Intel, and a name of two words lists none.
 */
export function suggest(value, index) {
  const text = bare(value);
  const found = matchSymbols(text, index);
  const symbol = ALIASES.find(([name]) => name === text.toLowerCase())?.[1];
  const known = symbol ? index.filter(([s]) => s === symbol) : [];
  if (known.length === 0 && found.entries[0]?.[0] === text.toUpperCase()) return found;
  const start = plain(text);
  const named = start.length < 2 ? [] : byName(index).filter(({ name }) => name.startsWith(start)).map(({ row }) => row);
  if (known.length + named.length === 0) return found;
  return { entries: [...new Set([...known, ...named, ...found.entries])].slice(0, MAX_SUGGESTIONS), symbolMatchCount: 0 };
}

/** Wire the box, its line and the ways to it. Returns the control, or null where there is no box. */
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
    // The worker takes letters alone, and what the box holds is what is sent.
    input.value = bare(input.value);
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

  // The ways to the box, from the top and from the foot: the cursor in it, inside the tap itself, or a phone does not
  // open its keyboard.
  for (const way of doc.querySelectorAll(".pt-jump, .pt-again")) way.addEventListener("click", (event) => {
    event.preventDefault();
    input.focus({ preventScroll: true });
    doc.querySelector(".pt-sign").scrollIntoView({ block: "start" });
  });

  return control;
}

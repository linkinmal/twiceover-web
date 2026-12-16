/**
 * keys — the two front-matter keys blog search reads from a post (ADR 1197 Decision 1).
 *
 * One quoted line each, comma-separated, because the lane's strict grammar has no list form
 * (frontmatter-grammar.mjs):
 *   stocks: "NVDA, ORCL"              the stocks the post is about, not ones it mentions
 *   terms: "iv crush, fcf, google"    what a trader types that the title, description and headings lack
 * `""` is an empty list. A term is matched and never shown. A reason repeats only a symbol that already
 * passed the symbol pattern, never other text from the field.
 */

export const MAX_STOCKS = 8;
export const MAX_TERMS = 12;
const TERM_MIN = 2;
const TERM_MAX = 40;
/** The Worker forwards a ticker only in this shape (worker/index.js TICKER_PATTERN; a test pins the two). */
export const STOCK_PATTERN = /^[A-Z]{1,6}$/;

const no = (reason) => ({ ok: false, reason });
const split = (text) => (text === "" ? [] : text.split(",").map((s) => s.trim()));

/**
 * @param {string} text the field's value
 * @param {{has(symbol: string): boolean}} listed the symbols of the committed symbol index
 * @returns {{ok: true, entries: string[]} | {ok: false, reason: string}}
 */
export function readStocks(text, listed) {
  const entries = split(text);
  if (entries.length > MAX_STOCKS) return no(`at most ${MAX_STOCKS} symbols`);
  if (!entries.every((s) => STOCK_PATTERN.test(s))) return no('US symbols in capitals, separated by commas, such as "NVDA, ORCL"; a name with no US symbol goes in terms');
  if (new Set(entries).size !== entries.length) return no("a symbol appears twice");
  const unknown = entries.find((s) => !listed.has(s));
  if (unknown) return no(`${unknown} is not in src/data/symbol-index.json: put a delisted or non-US name in terms, or run npm run symbol-index:generate for a new listing`);
  return { ok: true, entries };
}

/**
 * @param {string} text the field's value
 * @returns {{ok: true, entries: string[]} | {ok: false, reason: string}}
 */
export function readTerms(text) {
  const entries = split(text);
  if (entries.length > MAX_TERMS) return no(`at most ${MAX_TERMS} terms`);
  if (!entries.every((t) => t.length >= TERM_MIN && t.length <= TERM_MAX)) return no(`each term is ${TERM_MIN} to ${TERM_MAX} characters, separated by commas`);
  if (entries.some((t) => /[<>]/.test(t))) return no("no markup in a term");
  return { ok: true, entries };
}

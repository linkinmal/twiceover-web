/**
 * match — what a typed query finds in the blog's data module (ADR 1197 Decision 5). Pure: no DOM, no network,
 * no clock, so the fixed queries in the tests are the whole proof. The reader's bundle imports this file.
 *
 * Posts. A row carries `m`, its match words. Every word of the query must start one of them, with a plural
 * ignored: "dividends" finds "dividend". Rows come newest first and keep that order within a rank: a declared
 * symbol, then a company's name, then words of the title, then the rest. One character alone finds only the
 * posts that declare it as their symbol ("c", Citigroup).
 *
 * The analysis row. At most one stock, and only when the reader plainly named it (design build reference 7.3,
 * the Designer's ruling on #4725): an exact symbol, else a company's whole name, else the leading whole words of
 * exactly one company's name. Never a part of a word, so "oil" or "fed" offers no stock. Where several symbols carry
 * one name, the one a post declares, else the shortest: the list is in symbol order, and its first "JPMorgan Chase"
 * is a note (AMJB), not the stock (JPM).
 */

/** Lower case, possessives and punctuation gone, one space between words. The index builder uses it too. */
export const normalize = (text) =>
  String(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/'s\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const words = (text) => normalize(text).split(" ").filter(Boolean);

const LEGAL = new Set(["inc", "corp", "corporation", "co", "ltd", "plc", "holdings", "group", "new"]);
// The SEC's state tag at the end of some names: "/PA/", "/NEW".
const TAG = /\s*\/[A-Za-z]{2,3}\/?\s*$/;

// Everyday words that open some company's name ("Stock Yards", "Market Technology Acquisition"). Alone, such a word is
// the reader's subject, not the company; its ticker still finds it. Provisional, put to the Designer on #4725.
const EVERYDAY = new Set(
  "at balance bell business change consumer cross extra fifty formula free group growth income investors lands long made market material moving news non once option our paid price reserve six stock take third three trillion turn under value where".split(" "),
);

/** A company's name as a reader would type it: its words, without the legal endings. */
export function companyWords(name) {
  // Apostrophes go first, so "McDonald's" is the listed "McDonalds" and not a possessive of "McDonald".
  const w = words(String(name ?? "").replace(TAG, "").replace(/['’]/g, ""));
  while (w.length > 1) {
    const last = w[w.length - 1];
    if (LEGAL.has(last)) w.pop();
    else if ((last === "a" || last === "b") && w[w.length - 2] === "class") w.length -= 2;
    else break;
  }
  return w;
}

/** The same name for a reader's eyes: the SEC's own letters, without the legal endings. */
export function companyName(name) {
  const parts = String(name ?? "").replace(TAG, "").trim().split(/\s+/);
  while (parts.length > 1 && LEGAL.has(parts[parts.length - 1].toLowerCase().replace(/[^a-z]/g, ""))) parts.pop();
  // "DEERE & CO" must not be left as "DEERE &". The space before "and" keeps "Island" whole.
  return parts.join(" ").replace(/,$/, "").replace(/(\s*&|\s+and)$/i, "").replace(/,$/, "");
}

/** Whether `word` answers the query word `q`: it starts with it, a plural ignored. */
export const starts = (word, q) =>
  word.startsWith(q) || (q.length > 2 && q.endsWith("s") && word === q.slice(0, -1)) || (q.length > 3 && q.endsWith("es") && word === q.slice(0, -2));

/** Whether every query word starts some word of `haystack`. */
const covers = (haystack, query) => query.every((q) => haystack.some((w) => starts(w, q)));

function stockFor(body, dollar, data) {
  if (body.length < 2 && !dollar) return null;
  if (/^[A-Za-z]{1,6}$/.test(body)) {
    const symbol = body.toUpperCase();
    const exact = data.symbols.find(([s]) => s === symbol);
    if (exact) return exact;
  }
  const query = companyWords(body); // read as a name is, so "Oracle Corp" is Oracle
  if (body.length < 2 || !query.length || (query.length === 1 && EVERYDAY.has(query[0]))) return null;

  const whole = []; // the query is the company's whole name
  const leading = new Map(); // name -> entries, for names that begin with the query's whole words
  for (const entry of data.symbols) {
    // A cheap first look: a name that does not begin with the first word cannot match, and most do not.
    if (!entry[1].toLowerCase().startsWith(query[0])) continue;
    const name = companyWords(entry[1]);
    if (!query.every((q, i) => name[i] === q)) continue;
    if (name.length === query.length) whole.push(entry);
    else leading.set(name.join(" "), [...(leading.get(name.join(" ")) ?? []), entry]);
  }
  const declared = new Set(data.posts.flatMap((row) => row.s));
  const pick = (entries) => entries.find(([s]) => declared.has(s)) ?? entries.reduce((a, b) => (b[0].length < a[0].length ? b : a));
  if (whole.length) return pick(whole);
  return leading.size === 1 ? pick([...leading.values()][0]) : null;
}

/**
 * @param {string} raw the box's value
 * @param {{posts: {u:string, t:string, d:string, k:string, c:string, s:string[], m:string}[], symbols: [string, string][]}} data
 * @returns {{open: boolean, words: string[], posts: object[], stock: [string, string] | null}} `open` is whether
 *   the panel shows at all; `words` are the query's words, for marking; `stock` is the one stock to offer.
 */
export function search(raw, data) {
  const typed = String(raw).normalize("NFKC").trim();
  const dollar = typed.startsWith("$");
  const body = typed.replace(/^\$/, "").trim();
  const query = words(body);
  if (!body) return { open: false, words: query, posts: [], stock: null };

  const symbol = query.length === 1 ? query[0].toUpperCase() : null;
  const names = new Map(data.symbols);
  const rank = (row) => {
    if (row.s.includes(symbol)) return 0;
    if (row.s.some((s) => covers(words(names.get(s) ?? ""), query))) return 1;
    return covers(words(row.t), query) ? 2 : 3;
  };
  const found = body.length === 1 ? (row) => row.s.includes(symbol) : (row) => query.length > 0 && covers(row.m.split(" "), query);
  const posts = data.posts
    .filter(found)
    .map((row) => [rank(row), row])
    .sort((a, b) => a[0] - b[0]) // stable: newest first within a rank
    .map(([, row]) => row);

  const stock = stockFor(body, dollar, data);
  return { open: body.length >= 2 || posts.length > 0 || stock !== null, words: query, posts, stock };
}

/**
 * `text` cut into pieces, each with whether the query matched it: whole words, to mark. A query word of one
 * character marks nothing.
 * @returns {[string, boolean][]}
 */
export function marks(text, query) {
  const wanted = query.filter((q) => q.length > 1);
  const out = [];
  for (const piece of String(text).split(/([\p{L}\p{N}]+(?:['’]\p{L}+)?)/u)) {
    if (!piece) continue;
    const hit = words(piece).some((w) => wanted.some((q) => starts(w, q)));
    if (out.length && out[out.length - 1][1] === hit) out[out.length - 1][0] += piece;
    else out.push([piece, hit]);
  }
  return out;
}

/** Whether the query named this declared symbol, by itself or by its company's name. */
export const namesSymbol = (query, symbol, name) =>
  (query.length === 1 && query[0] === symbol.toLowerCase()) || (query.join(" ").length > 1 && covers(companyWords(name), query));

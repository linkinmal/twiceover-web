/**
 * match — what a typed query finds in the blog's data module (ADR 1197 Decision 5, rewritten for the matching pass
 * of 16 Dec on #4725). Pure: no DOM, no network, no clock, so the fixed queries in the tests are the whole proof. The
 * reader's bundle imports this file; the word lists it reads (filler, plain words, aliases, site pages) arrive in the
 * data module, so a list can change without the bundle changing.
 *
 * Posts. A row carries `m`, its match words. Every query word must match one of them: equal to it, or, from three
 * characters on, its start (a plural ignored). Filler words are dropped first. Rows keep the data's order (newest
 * first) within a rank: a declared symbol, then a company's name, then words of the title, then the rest. Within a
 * rank a post comes before a game or tool, whose date is its last edit, not its publication ("what is iv crush").
 *
 * The stock. At most one is named: a `$` word, else the leftmost run of up to four words that names one, longest
 * first. An alias wins over the symbol and name rules. In a query of several words, a word that is a plain trading
 * word, or one of the blog's own words whose stock no post is about, is not a stock. Then the Designer's rule
 * (build reference 7.3) decides whether it is offered: a `$` word or an alias always; else when a matched post
 * declares it; else the one stock every matched post that declares stocks shares; else none.
 *
 * What is listed, as `via`: `query`, the posts the whole query matched; else `stock`, the posts about the stock
 * offered; else `rest`, the posts matching the query's other words; else nothing, and the box shows the topics.
 *
 * One wrong letter (R7). When nothing at all matched, each word of five or more letters that is not one of the blog's
 * own words becomes the first, in alphabetical order, of the blog's words of five or more letters one edit away (a
 * letter changed, two swapped, one added or dropped), and the search runs once more, marked `fixed`. Only the blog's
 * words, never the SEC's names, so a typo can name only a stock the blog speaks of: "nvdia" is Nvidia, "tesal" is
 * nothing. After a correction a stock is offered only when the query names it and R5 would offer it so named, never
 * because the matched posts share one (R5 c): "naked" read as "named" offers none, nor "belly" read as "kelly"
 * (build reference 7.3).
 */

/** Whether `a` and `b` differ by one edit: a letter changed, two neighbours swapped, one added or dropped. */
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/**
 * One form for the query, `m`, aliases and page phrases. `s&p` is `sp`, `10-k` is `10k`, `10 q` is `10q`.
 * The index builder uses it too, so both sides of every comparison went through the same steps.
 */
export const normalize = (text) =>
  String(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/'s\b/g, "")
    .replace(/(?<=[\p{L}\p{N}])&(?=[\p{L}\p{N}])/gu, "")
    .replace(/(?<=\p{N})[-.](?=\p{L})|(?<=\p{L})[-.](?=\p{N})/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function words(text) {
  const out = [];
  for (const w of normalize(text).split(" ")) {
    if (!w) continue;
    const prev = out[out.length - 1];
    // A number then one letter ("10 q"), or two single letters ("s p"), are one word.
    if (prev && w.length === 1 && /\p{L}/u.test(w) && (/^\p{N}+$/u.test(prev) || (prev.length === 1 && /\p{L}/u.test(prev)))) out[out.length - 1] = prev + w;
    else out.push(w);
  }
  return out;
}

const LEGAL = new Set(["inc", "corp", "corporation", "co", "ltd", "plc", "holdings", "group", "new"]);
// The SEC's state tag at the end of some names: "/PA/", "/NEW".
const TAG = /\s*\/[A-Za-z]{2,3}\/?\s*$/;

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

/** Whether `word` answers the query word `q`: equal, or from three characters on its start; a plural ignored. */
export const starts = (word, q) =>
  (q.length < 3 ? word === q : word.startsWith(q)) || (q.length > 2 && q.endsWith("s") && word === q.slice(0, -1)) || (q.length > 3 && q.endsWith("es") && word === q.slice(0, -2));

/** Whether every query word starts some word of `haystack`. */
const covers = (haystack, query) => query.every((q) => haystack.some((w) => starts(w, q)));

// What a data module gives the matcher, worked out once per module.
const contexts = new WeakMap();
function context(data) {
  let ctx = contexts.get(data);
  if (ctx) return ctx;
  const list = (k) => new Set(data.words?.[k] ?? []);
  const stop = list("stop");
  const key = (text) => words(text).filter((w) => !stop.has(w)).join(" ");
  const pages = (data.pages ?? []).map((p) => ({ ...p, k: p.w.map((x) => ` ${words(x).join(" ")} `) }));
  ctx = {
    stop,
    plain: list("plain"),
    everyday: list("everyday"),
    cue: list("cue"),
    topic: list("topic"),
    alias: new Map((data.aliases ?? []).map(([k, s]) => [key(k), s])),
    targets: new Set((data.aliases ?? []).map(([, s]) => s)),
    declared: new Set(data.posts.flatMap((row) => row.s)),
    vocab: new Set(data.posts.flatMap((row) => row.m.split(" "))),
    names: new Map(data.symbols),
    named: data.symbols.map(([s, n]) => [s, n, companyWords(n)]),
    pages,
    pageWords: new Set(pages.flatMap((p) => p.k.map((k) => k.trim()).filter((k) => !k.includes(" ")))),
  };
  ctx.long = [...ctx.vocab].filter((v) => v.length > 4).sort();
  contexts.set(data, ctx);
  return ctx;
}

const entry = (ctx, symbol) => (ctx.names.has(symbol) ? [symbol, ctx.names.get(symbol)] : null);

/** The stock that `query` (normalized words) names by the symbol and name rules, or null. */
function stockFor(query, ctx, suffixed = false, whole = false) {
  if (!query.length || query.join("").length < 2) return null;
  // A lone everyday word is the reader's subject, not a company: neither the company whose name it opens ("Stock
  // Yards") nor the one whose symbol it is ("good", "life"). With `$` it is the symbol (the PM's list on 903ce84).
  if (query.length === 1 && ctx.everyday.has(query[0]) && !suffixed) return null;
  if (query.length === 1 && /^[a-z]{1,6}$/.test(query[0]) && !whole) {
    const exact = entry(ctx, query[0].toUpperCase());
    if (exact) return exact;
  }
  const all = []; // the query is the company's whole name
  const leading = new Map(); // name -> entries, for names that begin with the query's whole words
  for (const [s, n, name] of ctx.named) {
    if (name[0] !== query[0] || !query.every((q, i) => name[i] === q)) continue;
    if (name.length === query.length) all.push([s, n]);
    else leading.set(name.join(" "), [...(leading.get(name.join(" ")) ?? []), [s, n]]);
  }
  // Where several symbols carry one name: an alias target, then one a post is about, then the shortest. The list is in
  // symbol order, and its first "JPMorgan Chase" is a note (AMJB), not the stock (JPM).
  const pick = (list) => list.find(([s]) => ctx.targets.has(s)) ?? list.find(([s]) => ctx.declared.has(s)) ?? list.reduce((a, b) => (b[0].length < a[0].length ? b : a));
  if (all.length) return pick(all);
  return leading.size === 1 && !whole ? pick([...leading.values()][0]) : null;
}

/** Whether `w` is a listed symbol and no filler, plain or everyday word ("bac", "docu"; not "net", "open"). */
const symbolWord = (w, ctx) => ctx.names.has(w.toUpperCase()) && !ctx.stop.has(w) && !ctx.plain.has(w) && !ctx.everyday.has(w);

/** The stock one run of query words names, with whether it was named plainly (an alias), or null. */
function runStock(run, kept, several, ctx, cue = false) {
  const key = kept.join(" ");
  if (ctx.alias.has(key)) return { stock: entry(ctx, ctx.alias.get(key)), plainly: true };
  if (run.length === 1) {
    const w = run[0];
    // The words of our own pages ("pricing", "app") are never a stock without `$`.
    if (ctx.pageWords.has(w)) return null;
    // With other words around it, a plain trading word ("open interest") or one of the blog's own words whose stock no
    // post is about ("kelly criterion") is the reader's subject, not a company.
    // Right before "earnings" or "options", a word on the `cue` list is the stock the reader asks about ("hood earnings",
    // "plug options"), offered as if typed with `$`, ahead of the stock the matched posts share (the PM's re-read of
    // fcbae0e). Only listed words: "post earnings" is not POST.
    if (several && ctx.plain.has(w) && !cue) return null;
    const stock = stockFor(run, ctx);
    if (stock && several && ctx.vocab.has(w) && !ctx.declared.has(stock[0]) && !cue) return null;
    return stock && { stock, plainly: cue };
  }
  // A name with its company suffix ("target corporation", "strategy inc") names the company even when its word alone is
  // a trading word, so the suffix is dropped before the name is read.
  const name = companyWords(kept.join(" "));
  const stock = stockFor(run, ctx) ?? (name.length < kept.length ? stockFor(name, ctx, true) : null);
  return stock && { stock, plainly: false };
}

/**
 * @param {string} raw the box's value
 * @param {{posts: {u:string, t:string, d:string, k:string, c:string, s:string[], m:string}[], symbols: [string, string][],
 *   words?: {stop: string[], plain: string[], everyday: string[]}, aliases?: [string, string][], pages?: {u:string, t:string, w:string[]}[]}} data
 * @returns {{open: boolean, words: string[], posts: object[], stock: [string, string] | null, via: "query"|"stock"|"rest"|"some"|null,
 *   rest: string[], pages: {u:string, t:string}[]}} `open` is whether the panel shows at all; `words` are the words to
 *   mark; `rest` the words a `rest` or `some` list is on, for its label. `via: "some"` is R12: no stock named, and the
 *   posts matching the most of the query's words.
 */
export function search(raw, data, fixed = null) {
  const ctx = context(data);
  const typed = String(raw).normalize("NFKC").trim();
  let dollar = /(?:^|\s)\$([A-Za-z]{1,6})(?![\p{L}\p{N}])/u.exec(typed)?.[1].toLowerCase() ?? null;
  // A `$` before a word that is no symbol ("$oracle") is read as if it were not there.
  if (!ctx.names.has(dollar?.toUpperCase())) dollar = null;
  const body = typed.replace(/(^|\s)\$/g, "$1").trim();
  // Posts read a possessive as its word ("nvda's" is "nvda"); a name is also tried with its apostrophe dropped, as the
  // SEC writes it ("McDonald's" is "mcdonalds").
  const all = words(body);
  const bare = words(body.replace(/['’]/g, ""));
  const none = { open: false, words: [], posts: [], stock: null, via: null, rest: [], pages: [] };
  if (!body) return none;

  // One character alone finds only the posts that declare it as their symbol ("c", Citigroup).
  if (body.length === 1 && dollar === null) {
    const posts = data.posts.filter((row) => row.s.includes(body.toUpperCase()));
    return { ...none, open: posts.length > 0, words: all, posts, via: posts.length ? "query" : null };
  }

  const joined = ` ${all.join(" ")} `;
  const pages = dollar === null ? ctx.pages.filter((p) => p.k.some((k) => joined.includes(k))).map(({ u, t }) => ({ u, t })) : [];
  // The words a page phrase holds ("outlook" in "fed outlook"); the query's other words are still looked up.
  const phrased = new Set(dollar === null ? ctx.pages.flatMap((p) => p.k.filter((k) => joined.includes(k)).flatMap((k) => k.trim().split(" "))) : []);
  const q = dollar === null ? all.filter((w) => !ctx.stop.has(w)) : all;
  if (!q.length) return { ...none, open: true, pages };

  const rank = (query) => {
    const symbol = query.length === 1 ? query[0].toUpperCase() : null;
    return (row) => {
      if (row.s.includes(symbol)) return 0;
      if (row.s.some((s) => covers(companyWords(ctx.names.get(s)), query))) return 1;
      return covers(words(row.t), query) ? 2 : 3;
    };
  };
  // Posts in rank order, a post before a game or tool within a rank; stable, so newest first.
  const order = (rows, query) => {
    const r = rank(query);
    return rows
      .map((row) => [r(row) * 2 + (row.k === "post" ? 0 : 1), row])
      .sort((a, b) => a[0] - b[0])
      .map(([, row]) => row);
  };
  const find = (query) => order(data.posts.filter((row) => covers(row.m.split(" "), query)), query);

  // The named stock, and the query's other words.
  let named = null;
  let plainly = false;
  let byName = false; // the stock was named by the company's whole name, not its symbol or leading words
  let held = new Set(); // the words that named it, which a correction leaves alone
  let rest = q;
  if (dollar !== null) {
    named = entry(ctx, dollar.toUpperCase());
    plainly = true;
    rest = q.filter((w) => w !== dollar);
  } else {
    // Runs are read over the words as typed, so a name holding a filler word ("bank of montreal") is whole; a run that
    // starts or ends on filler is skipped.
    // A run that starts or ends on filler names a stock only as a company's whole name ("best buy"), R12b.
    const filler = (w) => ctx.stop.has(w);
    found: for (let i = 0; i < all.length; i++) {
      for (let n = Math.min(4, all.length - i); n > 0; n--) {
        const edge = filler(all[i]) || filler(all[i + n - 1]);
        if (edge && n < 2) continue;
        let hit;
        for (const list of bare.length === all.length ? [all, bare] : [all]) {
          const run = list.slice(i, i + n);
          const kept = run.filter((w) => !filler(w));
          if (!kept.length) continue;
          hit ??= edge
            ? (s => s && { stock: s, plainly: false })(stockFor(run, ctx, false, true))
            : runStock(run, kept, q.length > kept.length, ctx, n === 1 && (ctx.cue.has(run[0]) || symbolWord(run[0], ctx)) && /^(earnings|options?|stock|shares|calls|puts)$/.test(all[i + 1] ?? ""));
        }
        if (!hit?.stock) continue;
        ({ stock: named, plainly } = hit);
        held = new Set(all.slice(i, i + n));
        byName = companyWords(ctx.names.get(named[0])).join(" ") === all.slice(i, i + n).filter((w) => !filler(w)).join(" ");
        rest = [...all.slice(0, i), ...all.slice(i + n)].filter((w) => !filler(w));
        break found;
      }
    }
  }

  // What the whole query matched. A `$` query lists only the posts about its stock, or those on its other words.
  const matched = dollar === null ? find(q) : [];
  const shared = [...new Set(matched.flatMap((row) => row.s))];
  // (c) needs every matched post to be about that stock. A game or tool names none and is set aside, as the Designer
  // ruled; a post that names none is a subject the reader may mean ("market"), so it counts against.
  // In a query of two or more words, the first listed post's title must hold every word, or the shared stock is the
  // posts' subject and not the reader's: "jensen huang" is NVDA, "put options" is not PLTR (build reference 7.3 R5).
  const aboutOne =
    shared.length === 1 && matched.every((row) => row.s.length || row.k !== "post") && (q.length < 2 || covers(words(matched[0].t), q));
  let stock = null;
  if (plainly || !matched.length || (named && shared.includes(named[0]))) stock = named;
  // (c) is not for a query that is a company's whole name no matched post declares: "merck" in a post about Silence
  // offers neither (Decision 5, d7dbe55).
  // Nor is it for a query that matched one of our pages: "rsi" is the Key levels row, not the stock its posts share.
  else if (aboutOne && !fixed && !byName && !pages.length) stock = entry(ctx, shared[0]);
  // A query that is exactly a traded symbol never offers another company: "bac" is BAC, though "back" is in a post
  // about NVDA. One that is no plain or everyday word offers its own stock whatever longer words the posts hold; one
  // that is ("net", "open") offers its own only by the rules above, else none (the PM's re-test of a7a305d).
  if (dollar === null && all.length === 1 && named?.[0] === all[0].toUpperCase()) stock = symbolWord(all[0], ctx) ? named : stock?.[0] === named[0] ? stock : null;

  let posts = matched;
  let via = matched.length ? "query" : null;
  if (!posts.length && stock) {
    posts = data.posts.filter((row) => row.s.includes(stock[0]));
    via = posts.length ? "stock" : null;
    if (!posts.length && rest.length) {
      posts = find(rest);
      via = posts.length ? "rest" : null;
    }
  }
  if (!fixed && dollar === null && !posts.length && !pages.length) {
    // One wrong letter (R7) first, then one more search, which ends in R12 if it must. A word is corrected to the blog
    // word one edit away that shares its first letter, else any, alphabetical within each; never a word naming the stock,
    // nor a known real word on `plain` or `everyday` ("block" is not "black"), nor a word that finds a post on its own
    // ("calls", a plural of the blog's "call", is not "falls").
    const fix = (w) =>
      w.length < 5 || ctx.vocab.has(w) || ctx.stop.has(w) || ctx.plain.has(w) || ctx.everyday.has(w) || held.has(w) || find([w]).length ? w : (ctx.long.find((v) => v[0] === w[0] && near(w, v)) ?? ctx.long.find((v) => near(w, v)) ?? w);
    const again = all.map(fix);
    if (again.join() !== all.join()) return search(again.join(" "), data, new Set(again.filter((w, i) => w !== all[i])));
  }
  // A query of several words never dead-ends while a real word of it matches a post (R12): the best group only, the
  // posts matching the most of its words, carrying the words they match for the label. A word on `plain` or `everyday`
  // counts alone only when it is a blog subject on `topic` ("theta gang", "coin toss"); else "real estate" or "stock
  // split" would list an unrelated post. Every word is in the pool, a stock's included ("rut qqxqz" keeps the Russell
  // post); a stock never comes from it.
  // Under a page row the pool is the words outside its phrase, one is enough, and they come before the row ("fed
  // outlook" lists the Fed posts, then the Outlook row); a phrase that is the whole query is its row alone ("options
  // flow"). R7 does not run under a page row.
  const counts = (w) => ctx.topic.has(w) || (!ctx.plain.has(w) && !ctx.everyday.has(w));
  const pool = pages.length ? q.filter((w) => !phrased.has(w) && counts(w)) : q;
  if (!posts.length && dollar === null && pool.length > (pages.length ? 0 : 1)) {
    let best = 0;
    let top = [];
    for (const row of data.posts) {
      const hit = pool.filter((w) => covers(row.m.split(" "), [w]));
      if (!hit.some(counts) || hit.length < best) continue;
      if (hit.length > best) [best, top] = [hit.length, []];
      top.push([row, hit]);
    }
    if (top.length) {
      const on = new Set(top.flatMap(([, hit]) => hit));
      rest = pool.filter((w) => on.has(w));
      // Within the group (R15, Decision 5 at 2f490f3): a post on a word the reader typed before one only on a word a
      // correction guessed; then one whose title holds a word it matched ("earnings date" before the yield curve); then a
      // post on a word fewer posts carry ("inflation" before "data"); then the usual order, a post before a game or tool,
      // newest first.
      const carry = new Map(rest.map((w) => [w, data.posts.filter((row) => covers(row.m.split(" "), [w])).length]));
      const key = new Map(
        top.map(([row, hit]) => [
          row,
          (fixed && hit.every((w) => fixed.has(w)) ? 2e6 : 0) +
            (hit.some((w) => covers(words(row.t), [w])) ? 0 : 1e6) +
            Math.min(...hit.map((w) => carry.get(w))),
        ]),
      );
      posts = order(top.map(([row]) => row), rest).sort((a, b) => key.get(a) - key.get(b));
      via = stock ? "rest" : "some";
    }
  }
  return { open: true, words: via === "rest" || via === "some" ? rest : q, posts, stock, via, rest, pages, fixed: !!fixed };
}

// A word as the reader sees it in a title, so "S&P" or "10-Q" is marked whole.
const PIECE = /([\p{L}\p{N}]+(?:(?:&|(?<=\p{N})[-.](?=\p{L})|(?<=\p{L})[-.](?=\p{N}))[\p{L}\p{N}]+)*(?:['’]\p{L}+)?)/u;

/**
 * `text` cut into pieces, each with whether the query matched it: whole words, to mark. A query word of one
 * character marks nothing.
 * @returns {[string, boolean][]}
 */
export function marks(text, query) {
  const wanted = query.filter((q) => q.length > 1);
  const out = [];
  for (const piece of String(text).split(PIECE)) {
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

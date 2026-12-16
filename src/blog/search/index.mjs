/**
 * index — the rows of the blog's search data module (ADR 1197 Decision 2). Pure. Its two sources are the
 * published posts and the games and tools, and no other, so what no page shows cannot be searched.
 *
 * A row: `u` address, `t` title, `d` New York date, `k` post, game or tool, `c` topic, `s` declared symbols,
 * `m` the words a query matches: title, description, `##` headings, topic label, terms, and each declared
 * symbol with its SEC name, and for a game or tool its kind word, so "tools" finds the tools. No body text.
 *
 * `searchData` is the whole data module: the rows, the symbol list and the matcher's word lists, refused at build when
 * a list breaks a rule the matcher relies on (ADR 1197 Decision 3).
 */
import { toNewYorkIso } from "../format.mjs";
import { TOPIC_LABELS } from "../labels.mjs";
import { parsePublishTime } from "../publish.mjs";
import { ALIASES } from "./aliases.mjs";
import { companyWords, words } from "./match.mjs";
import { SITE_PAGES } from "./site-pages.mjs";
import { CUE, KEEP, TOPIC } from "./keep.mjs";
import SWEPT from "./plain-words.json" with { type: "json" };
import { EVERYDAY, PLAIN, STOP } from "./words.mjs";

/** `plain` as shipped: the hand list and the dictionary sweep, less Growth's keep list (R13). */
export const PLAIN_ALL = Object.freeze([...new Set([...PLAIN, ...SWEPT])].filter((w) => !KEEP.includes(w)).sort());

const headings = (body) => [...String(body ?? "").matchAll(/^##[ \t]+(.+)$/gm)].map((m) => m[1]);
const matchText = (parts) => [...new Set(parts.flatMap((p) => (Array.isArray(p) ? p : words(p))))].join(" ");

/**
 * @param {object} a
 * @param {{id: string, body?: string, data: {title: string, description: string, publishAt: string, topic: string, stocks?: string[], terms?: string[]}}[]} a.posts published posts only
 * @param {{path: string, kind: "game"|"tool", title: string, description: string, topic: string, updatedAt: string, terms?: string[]}[]} a.playables
 * @param {[string, string][]} a.symbols the committed symbol index
 * @returns {{u: string, t: string, d: string, k: string, c: string, s: string[], m: string}[]} newest first
 */
export function buildRows({ posts, playables, symbols }) {
  const names = new Map(symbols);
  const row = (u, k, time, data, extra = []) => {
    const s = data.stocks ?? [];
    return {
      at: parsePublishTime(time),
      row: {
        u,
        t: data.title,
        d: toNewYorkIso(time).slice(0, 10),
        k,
        c: data.topic,
        s,
        m: matchText([data.title, data.description, TOPIC_LABELS[data.topic], ...extra, ...(data.terms ?? []), ...s, ...s.map((x) => companyWords(names.get(x)))]),
      },
    };
  };
  return [
    ...posts.map((p) => row(`/blog/${p.id}`, "post", p.data.publishAt, p.data, headings(p.body))),
    ...playables.map((p) => row(p.path, p.kind, p.updatedAt, p, [p.kind])),
  ]
    .sort((a, b) => b.at - a.at || (a.row.u < b.row.u ? -1 : 1))
    .map((x) => x.row);
}

const TICKER = /^[A-Z]{1,6}$/;
export const LIMITS = Object.freeze({ aliases: 60, pages: 8, phraseWords: 4 });

/**
 * The data module's object. Throws, naming the entry, when a list breaks a rule: an alias whose target is not a listed
 * symbol, a key that is not unique once normalized, outside 2 to 40 characters or holding `<` or `>`; more than 60
 * aliases; a list word that is not one normalized word; more than 8 pages, or a phrase of more than 4 words.
 */
export function searchData({ posts, symbols, lists = { stop: STOP, plain: PLAIN_ALL, everyday: EVERYDAY, cue: CUE, topic: TOPIC }, aliases = ALIASES, pages = SITE_PAGES }) {
  const fail = (msg) => {
    throw new Error(`blog search data: ${msg}`);
  };
  for (const [name, list] of Object.entries(lists)) for (const w of list) if (words(w).join(" ") !== w || w.includes(" ")) fail(`${name} word "${w}" is not one normalized word`);
  const listed = new Set(symbols.map(([s]) => s));
  if (aliases.length > LIMITS.aliases) fail(`${aliases.length} aliases, over ${LIMITS.aliases}`);
  const keys = new Set();
  for (const [key, target] of aliases) {
    if (!TICKER.test(target) || !listed.has(target)) fail(`alias "${key}" points at ${target}, not a row of src/data/symbol-index.json`);
    if (key.length < 2 || key.length > 40 || /[<>]/.test(key)) fail(`alias "${key}" must be 2 to 40 characters with no < or >`);
    const k = words(key).join(" ");
    if (keys.has(k)) fail(`alias "${key}" is the same as another once normalized`);
    keys.add(k);
  }
  if (pages.length > LIMITS.pages) fail(`${pages.length} site pages, over ${LIMITS.pages}`);
  for (const p of pages) for (const w of p.w) if (!words(w).length || words(w).length > LIMITS.phraseWords) fail(`page phrase "${w}" must be 1 to ${LIMITS.phraseWords} words`);
  return { posts, symbols, words: { stop: [...lists.stop], plain: [...lists.plain], everyday: [...lists.everyday], cue: [...(lists.cue ?? [])], topic: [...(lists.topic ?? [])] }, aliases: aliases.map(([k, s]) => [k, s]), pages: pages.map(({ u, t, w }) => ({ u, t, w: [...w] })) };
}

#!/usr/bin/env node
/**
 * Regenerate `src/blog/search/plain-words.json`: the dictionary words that name a stock on their own, which the blog
 * search does not read as a stock in a query of several words (ADR 1197 Decision 5, R13 on stock-analyst-platform#4725).
 *
 *     node scripts/gen-plain-words.mjs [dictionary]   # default /usr/share/dict/words
 *
 * A word is swept when the matcher, given it beside a word that names nothing and no posts, offers a stock: a symbol
 * ("cat"), a company's whole name ("strategy") or the one name it opens. Every such word is plain except Growth's keep
 * list (`src/blog/search/keep.mjs`). Run by hand, like `gen-symbol-index.mjs`, and again whenever the symbol index is
 * regenerated; only the output is committed, so a build never reads a dictionary.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import symbolIndex from "../src/data/symbol-index.json" with { type: "json" };
import { searchData } from "../src/blog/search/index.mjs";
import { KEEP } from "../src/blog/search/keep.mjs";
import { search, words } from "../src/blog/search/match.mjs";
import { EVERYDAY, STOP } from "../src/blog/search/words.mjs";

/** The swept words of `dictionary`, sorted: each lower-case word that names a stock beside a word that names nothing. */
export function sweep(dictionary, symbols, keep = KEEP) {
  const data = searchData({ posts: [], symbols, lists: { stop: STOP, plain: [], everyday: EVERYDAY }, aliases: [], pages: [] });
  const kept = new Set(keep);
  const found = new Set();
  for (const line of dictionary.split("\n")) {
    const w = line.trim();
    if (!/^[a-z]{2,12}$/.test(w) || kept.has(w) || found.has(w) || words(w).join(" ") !== w) continue;
    if (search(`${w} qqxqz`, data).stock) found.add(w);
  }
  return [...found].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = sweep(readFileSync(process.argv[2] ?? "/usr/share/dict/words", "utf8"), symbolIndex.symbols);
  writeFileSync(new URL("../src/blog/search/plain-words.json", import.meta.url), `${JSON.stringify(out)}\n`);
  console.log(`${out.length} plain words`);
}

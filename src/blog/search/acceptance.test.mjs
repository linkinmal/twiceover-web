/**
 * The PM's acceptance table (stock-analyst-platform#4725, "PM: scope") as fixed queries over the real posts, games
 * and tools. The corpus is the posts published by 16 Dec 2026, so a later post can never turn a row red: what a
 * query must find is pinned, and an edit to one of those posts that loses it fails here.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseFrontmatter } from "@astrojs/markdown-remark";
import { describe, expect, it } from "vitest";
import symbolIndex from "../../data/symbol-index.json" with { type: "json" };
import { PLAYABLES } from "../playables.mjs";
import { publishedPosts } from "../publish.mjs";
import { postSchema } from "../schema.mjs";
import { buildRows, searchData } from "./index.mjs";
import { KEEP } from "./keep.mjs";
import { companyName, search } from "./match.mjs";

const DIR = join(process.cwd(), "src/content/blog");
const all = readdirSync(DIR).map((file) => {
  const { frontmatter, content } = parseFrontmatter(readFileSync(join(DIR, file), "utf8"));
  return { id: file.replace(/\.md$/, ""), body: content, data: postSchema.parse(frontmatter) };
});
const corpus = publishedPosts(all.map((p) => ({ ...p, publishAt: p.data.publishAt })), new Date("2026-12-17T00:00:00-05:00"));
const data = searchData({ posts: buildRows({ posts: corpus, playables: PLAYABLES, symbols: symbolIndex.symbols }), symbols: symbolIndex.symbols });

const HUANG = "/blog/nvidia-huang-back-investigation-open";
const LATE = "/blog/nvidia-late-filing-notice-controls";
const ORACLE = "/blog/oracle-profit-free-cash-flow";
const WEEK = "/blog/earnings-this-week-micron-oracle-nike-accenture";
const urls = (q) => search(q, data).posts.map((p) => p.u);
const offered = (q) => search(q, data).stock?.[0] ?? null;

describe("the corpus", () => {
  it("is the 26 posts of 16 Dec, so the queries below are not run over nothing", () => {
    expect(corpus).toHaveLength(26);
  });
});

describe("the acceptance table", () => {
  const rows = [
    ["NVDA", [HUANG, LATE], "NVDA"],
    ["nvda", [HUANG, LATE], "NVDA"],
    ["$NVDA", [HUANG, LATE], "NVDA"],
    ["Nvidia", [HUANG, LATE], "NVDA"],
    ["ORCL", [ORACLE, WEEK], "ORCL"],
    ["Oracle", [ORACLE, WEEK], "ORCL"],
    ["PLTR", ["/blog/13f-burry-palantir-puts"], "PLTR"],
    ["LITE", ["/blog/marvell-lumentum-offer-value"], "LITE"],
    ["Lumentum", ["/blog/marvell-lumentum-offer-value"], "LITE"],
    ["fcf", [ORACLE]],
    ["IV crush", ["/blog/iv-crush-call-before-earnings"]],
    ["assignment", ["/blog/early-assignment-before-dividend", "/blog/expiring-option-after-the-close", "/blog/play/choose-your-path-assignment"]],
    ["dividends", ["/blog/early-assignment-before-dividend"]],
    ["straddle", ["/blog/tools/implied-move-from-a-straddle"]],
  ];

  it.each(rows)("%s finds its posts in the first five", (query, expected, stock) => {
    const first = urls(query).slice(0, 5);
    for (const u of expected) expect.soft(first, `${query} -> ${u}`).toContain(u);
    if (stock) expect.soft(offered(query), `${query} offers`).toBe(stock);
  });

  // Options words a page is about and its title and headings do not say (the PM's follow-up on #4725).
  it.each([
    ["theta", "/blog/tools/overnight-call"],
    ["time decay", "/blog/tools/overnight-call"],
    ["dte", "/blog/tools/overnight-call"],
    ["days to expiration", "/blog/tools/overnight-call"],
    ["itm", "/blog/play/choose-your-path-assignment"],
  ])("%s finds its page", (query, page) => {
    expect(urls(query)).toContain(page);
  });

  // An options word that is also a company: the stock is offered, and the box keeps the topics (box.test.mjs).
  it("delta offers the airline's stock", () => {
    expect(offered("delta")).toBe("DAL");
  });

  it("marks the game and the tool as such", () => {
    const kind = (q, u) => search(q, data).posts.find((p) => p.u === u)?.k;
    expect.soft(kind("assignment", "/blog/play/choose-your-path-assignment")).toBe("game");
    expect.soft(kind("straddle", "/blog/tools/implied-move-from-a-straddle")).toBe("tool");
  });

  it.each(["TSLA", "Tesla"])("%s has no post and offers TSLA", (query) => {
    expect.soft(urls(query)).toEqual([]);
    expect.soft(offered(query)).toBe("TSLA");
  });

  it("zzqx finds neither a post nor a stock, so the box shows the topics", () => {
    expect.soft(urls("zzqx")).toEqual([]);
    expect.soft(offered("zzqx")).toBeNull();
  });

  // The Designer's ruling: a word of the blog's subject matter is not a stock's name, over the real symbol index.
  it.each(["oil", "fed", "short", "call", "iv", "IV crush", "assignment", "dividends", "straddle", "market", "stock", "price", "news", "free", "value"])("%s offers no stock", (query) => {
    expect(offered(query)).toBeNull();
  });

  it.each([["apple", "AAPL"], ["home depot", "HD"], ["palantir", "PLTR"], ["micron", "MU"], ["$c", "C"], ["$on", "ON"]])("%s names one company", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  // Real names several symbols share, or that a reader writes with an apostrophe or a legal ending.
  it.each([["jpmorgan", "JPM"], ["JPMorgan Chase", "JPM"], ["target corporation stock", "TGT"], ["block", "XYZ"], ["bank of montreal", "BMO"], ["shell", "SHEL"], ["McDonald's", "MCD"], ["Oracle Corp", "ORCL"]])(
    "%s offers the common stock",
    (query, stock) => {
      expect(offered(query)).toBe(stock);
    },
  );

  it("shows a company's name with nothing dangling at its end", () => {
    const stock = search("jpmorgan", data).stock;
    expect.soft(stock?.[0]).toBe("JPM");
    expect.soft(companyName(stock?.[1])).toBe("JPMORGAN CHASE");
  });

  it("a single character opens the panel only for a symbol a post is about, or after $", () => {
    expect.soft(search("c", data)).toMatchObject({ open: true, stock: null, posts: [{ u: "/blog/earnings-release-filed-or-furnished" }] });
    expect.soft(search("c", data).posts).toHaveLength(1);
    expect.soft(search("z", data).open).toBe(false);
    expect.soft(search("a", data).open).toBe(false);
  });
});

// The matching pass (16 Dec, #4725): Growth's trader test, the PM's must-offer and must-not tables, the Designer's
// R5 table and the PM's R9 list, as fixed queries over the same corpus. The earlier table above still has to pass.
describe("the matching pass", () => {
  const BURRY = "/blog/13f-burry-palantir-puts";
  const MICRON = "/blog/earnings-this-week-micron-oracle-nike-accenture";
  const IV_POST = "/blog/iv-crush-call-before-earnings";
  const IV_TOOL = "/blog/tools/overnight-call";
  const CITI = "/blog/earnings-release-filed-or-furnished";
  const via = (q) => search(q, data).via;
  const pages = (q) => search(q, data).pages.map((p) => p.u.replace(/\?[^#]*/, ""));

  // [typed, stock offered or null, posts that must be listed, how they are listed]
  it.each([
    // R1: a stock word with other words never dead-ends.
    ["tsla earnings", "TSLA", [WEEK], "rest"],
    ["tesla earnings", "TSLA", [WEEK], "rest"],
    ["aapl options", "AAPL", [], "rest"],
    ["spy 0dte", "SPY", [], null],
    ["nvda earnings", "NVDA", [HUANG, LATE], "stock"],
    ["nvidia earnings", "NVDA", [HUANG, LATE], "stock"],
    ["mu earnings", "MU", [MICRON], "query"],
    ["earnings $tsla", "TSLA", [WEEK], "rest"],
    ["google earnings", "GOOGL", [WEEK], "rest"],
    // R2: filler goes.
    ["what is iv crush", null, [IV_POST, IV_TOOL], "query"],
    ["iv crush", null, [IV_POST, IV_TOOL], "query"],
    // R3: a form number is one word however it is typed.
    ["10q", "NVDA", [HUANG, LATE], "query"],
    ["10-q", "NVDA", [HUANG, LATE], "query"],
    ["10 q", "NVDA", [HUANG, LATE], "query"],
    ["8k", null, [CITI], "query"],
    ["8-k", null, [CITI], "query"],
    // R5: the Analyze row follows the posts.
    ["citi", "C", [CITI], "query"],
    ["fcf", null, [ORACLE], "query"], // FCF is a traded symbol, so never ORCL; "fcf" is free cash flow, on plain
    ["jensen huang", "NVDA", [HUANG], "query"],
    ["burry", "PLTR", [BURRY], "query"],
    ["13f", "PLTR", [BURRY], "query"],
    ["mu", "MU", [MICRON], "query"],
    ["kelly", null, ["/blog/kelly-rule-bet-size"], "query"],
    ["csp", null, ["/blog/play/choose-your-path-assignment"], "query"],
    ["game", null, ["/blog/play/coin"], "query"],
    ["dte", null, [IV_TOOL], "query"],
    ["earnings", null, [WEEK], "query"],
    // R6: the names traders use. `$` still means the symbol.
    ["google", "GOOGL", [], null],
    ["alphabet", "GOOGL", [], null],
    ["facebook", "META", [], null],
    ["coke", "KO", [], null],
    ["$coke", "COKE", [], null],
    ["chase", "JPM", [], null],
    ["j&j", "JNJ", [], null],
    ["johnson and johnson", "JNJ", [], null],
    // Every word is in the R12 pool, a name's own included, so the posts on "bank" follow the offer.
    ["bank of montreal", "BMO", ["/blog/xiv-prospectus-zero-2018", "/blog/earnings-release-filed-or-furnished"], "rest"],
    ["s&p", "SPY", [], undefined],
    ["spx", "SPY", [], undefined],
    // R8: the kind is searchable.
    ["tools", null, [IV_TOOL, "/blog/tools/option-payoff-calculator"], "query"],
    ["games", null, ["/blog/play/coin", "/blog/play/guess-the-gap"], "query"],
    // `$` words.
    ["$open", "OPEN", [], null],
    ["$low", "LOW", [], null],
    ["$app", "APP", [], null],
    ["$on", "ON", [], null],
    ["$oracle", "ORCL", [ORACLE], "query"],
    ["nvda's earnings", "NVDA", [HUANG, LATE], "stock"],
    ["nvidia's", "NVDA", [HUANG, LATE], "query"],
  ])("%s offers %s", (query, stock, listed, how) => {
    expect.soft(offered(query), `${query} offers`).toBe(stock);
    for (const u of listed) expect.soft(urls(query), `${query} lists ${u}`).toContain(u);
    if (how !== undefined) expect.soft(via(query), `${query} lists via`).toBe(how);
  });

  // The PM's must-not table: a trading word that is also a symbol is not offered, alone or with other words.
  it.each(["open interest", "low iv", "cash secured put", "key levels", "gap up", "cost basis", "net debit", "all time high", "app", "outlook", "pricing", "iron condor", "bull put spread", "max pain", "delta hedging", "gold price", "option pricing", "how it works", "kelly criterion"])(
    "%s offers no stock",
    (query) => {
      expect(offered(query)).toBeNull();
    },
  );

  // R2 and R4: filler alone, and one or two letters, never find the start of a longer word.
  it.each(["on", "it", "in", "the", "how to"])("%s finds nothing", (query) => {
    expect.soft(urls(query)).toEqual([]);
    expect.soft(offered(query)).toBeNull();
  });

  it("lists the IV crush post before its calculator: within a rank a post comes before a tool", () => {
    expect(urls("what is iv crush").slice(0, 2)).toEqual([IV_POST, IV_TOOL]);
  });

  it("finds a short word whole, never as the start of another (mu is not 'must' or 'multiple')", () => {
    expect(urls("mu")).toEqual([MICRON]);
  });

  // R9: our own words reach the product, under any post that matches.
  it.each([
    ["twiceover", "/how-our-analysis-works"],
    ["pricing", "/pricing"],
    ["app", "/app"],
    ["options flow", "/how-our-analysis-works#s-large-options-trades"],
    ["insider", "/how-our-analysis-works#s-insiders"],
    ["key levels", "/how-our-analysis-works#s-technicals-and-levels"],
    ["outlook", "/how-our-analysis-works#s-projected-prices"],
    ["how it works", "/how-our-analysis-works"],
  ])("%s offers the page %s", (query, page) => {
    expect(pages(query)).toEqual([page]);
  });

  it("a page needs its whole word: app is not apple, and $ means a stock", () => {
    expect.soft(pages("apple")).toEqual([]);
    expect.soft(offered("apple")).toBe("AAPL");
    expect.soft(pages("$app")).toEqual([]);
    expect.soft(urls("pricing").length).toBeGreaterThan(0); // option pricing posts still come first
  });

  it("every alias points at a listed symbol, and the eight funds can be analyzed", () => {
    for (const [, s] of data.aliases) expect.soft(data.symbols.some(([x]) => x === s), s).toBe(true);
    for (const s of ["IWM", "VTI", "VOO", "TLT", "SMH", "ARKK", "SOXL", "TQQQ"]) expect.soft(offered(s), s).toBe(s);
  });
});

// R7, one wrong letter (the PM's last item in the matching pass, #4725): corrected against the blog's own words only.
describe("one wrong letter", () => {
  it.each([
    ["nvdia", "NVDA", "/blog/nvidia-late-filing-notice-controls"],
    ["palantr", "PLTR", "/blog/13f-burry-palantir-puts"],
    ["oracel", "ORCL", "/blog/oracle-profit-free-cash-flow"],
    ["micorn", "MU", "/blog/earnings-this-week-micron-oracle-nike-accenture"],
    ["eanrings", null, "/blog/earnings-this-week-micron-oracle-nike-accenture"],
    ["straddel", null, "/blog/tools/implied-move-from-a-straddle"],
    ["kelly critrion", null, "/blog/kelly-rule-bet-size"],
    ["nvidia earnigns", "NVDA", "/blog/nvidia-late-filing-notice-controls"],
  ])("%s finds what the word finds", (query, stock, page) => {
    expect.soft(offered(query), `${query} offers`).toBe(stock);
    expect.soft(urls(query), `${query} lists`).toContain(page);
  });

  // The PM's must-not table, typed with one wrong letter: still no stock.
  it.each(["open interst", "low ivv", "cash securd put", "key levles", "gap upp", "cost bassis", "net debitt", "all time hihg", "iron condr", "max pian", "delta hedgng", "kely criterion", "outlok", "pricng"])(
    "%s offers no stock",
    (query) => {
      expect(offered(query)).toBeNull();
    },
  );

  // The Designer's gate on PR 248: a real word read as a blog word must not bring a stock the posts merely declare.
  it.each(["naked", "accept", "audio", "gross", "depth", "national", "cancel", "belly", "beady", "agreed"])("%s offers no stock", (query) => {
    expect(offered(query)).toBeNull();
  });

  it("marks a corrected search, and says what it read", () => {
    expect.soft(search("nvdia", data)).toMatchObject({ fixed: true, via: "query", words: ["nvidia"] });
    expect.soft(offered("nvdia")).toBe("NVDA");
    expect.soft(search("nvidia", data).fixed).toBe(false);
  });

  it("names no stock the blog does not speak of, and leaves a $ query and a match alone", () => {
    expect.soft(offered("tesal")).toBeNull();
    expect.soft(offered("tesla")).toBe("TSLA");
    expect.soft(offered("$coke")).toBe("COKE"); // a $ symbol is taken as typed
    expect.soft(offered("$nvdia")).toBe("NVDA"); // a $ before no symbol is read as absent, then corrected
    expect.soft(offered("zzqxy")).toBeNull();
    expect.soft(offered("delta")).toBe("DAL"); // a word that names something is never "corrected"
  });
});

// Growth's re-test of the matching pass (#4725, R12 to R13): a query of several words never dead-ends while a real word
// of it matches a post, and a trading word that is a company's whole name offers no stock.
describe("re-test of the matching pass", () => {
  it.each([
    ["fed meeting", ["/blog/fed-dot-plot-record", "/blog/fed-decision-two-year-above-forecast"], ["fed"]],
    ["earnings play", ["/blog/earnings-this-week-micron-oracle-nike-accenture"], ["earnings"]],
    // The assignment game is about a put the reader sold, and its terms say so (Growth's re-test of 48c9883).
    ["selling puts", ["/blog/play/choose-your-path-assignment"], null],
    ["ex dividend date", ["/blog/early-assignment-before-dividend"], ["ex", "dividend"]],
    ["why did oil go negative", ["/blog/oil-below-zero-april-2020"], null],
    ["how to calculate implied move", ["/blog/tools/implied-move-from-a-straddle"], null],
    ["how does iv crush work", ["/blog/iv-crush-call-before-earnings"], null],
  ])("%s lists its posts", (query, pages, on) => {
    const result = search(query, data);
    for (const page of pages) expect.soft(result.posts.map((p) => p.u), query).toContain(page);
    expect.soft(result.posts[0].u, `${query} leads`).toBe(pages[0]);
    expect.soft(result.stock, `${query} offers`).toBeNull();
    if (on) expect.soft(result.rest, `${query} is on`).toEqual(on);
    expect.soft(result.via, `${query} lists via`).toMatch(/^(query|some)$/);
  });

  // R5 (c) after the R13 sweep (Decision 5, d7dbe55): a company's whole name that no matched post declares offers nothing.
  it.each([
    ["merck", null],
    ["nasdaq", null],
    ["target", null],
    ["csp", null],
    ["fcf", null],
    ["citi", "C"],
    ["jensen huang", "NVDA"],
    ["burry", "PLTR"],
    ["nvidia", "NVDA"],
    ["oracle", "ORCL"],
  ])("%s offers %s", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  // Growth's read of the typo deploy: a wrong letter is corrected before the several-word fallback, beside a stock too.
  it("corrects a wrong letter beside a stock, and prefers a word with the same first letter", () => {
    expect.soft(offered("tsla earnigns")).toBe("TSLA");
    expect.soft(urls("tsla earnigns")).toContain("/blog/earnings-this-week-micron-oracle-nike-accenture");
    expect.soft(offered("aapl earnings date")).toBe("AAPL");
    expect.soft(urls("aapl earnings date")).toContain("/blog/earnings-this-week-micron-oracle-nike-accenture");
    expect.soft(urls("fomc metting")).toContain("/blog/fed-dot-plot-record");
    expect.soft(urls("fomc metting")[0]).toBe("/blog/fed-dot-plot-record"); // "meeting" is no blog word; the Fed posts lead
    expect.soft(offered("apple")).toBe("AAPL"); // a word naming the stock is never corrected
    expect.soft(offered("rut")).toBe("IWM");
    expect.soft(offered("russell 2000")).toBe("IWM");
    expect.soft(urls("rut")).toContain("/blog/russell-rebalance-two-trillion");
  });

  // The PM's added site-page phrases: each gives its row and offers no stock without `$`.
  it.each([
    ["support", "#s-technicals-and-levels"],
    ["resistance", "#s-technicals-and-levels"],
    ["support and resistance", "#s-technicals-and-levels"],
    ["fibonacci", "#s-technicals-and-levels"],
    ["fib", "#s-technicals-and-levels"],
    ["moving average", "#s-technicals-and-levels"],
    ["rsi", "#s-technicals-and-levels"],
    ["unusual options activity", "#s-large-options-trades"],
    ["options activity", "#s-large-options-trades"],
    ["uoa", "#s-large-options-trades"],
    ["forecast", "#s-projected-prices"],
    ["price forecast", "#s-projected-prices"],
    ["projected prices", "#s-projected-prices"],
  ])("%s gives the page row %s and no stock", (query, anchor) => {
    expect.soft(search(query, data).pages.map((p) => p.u).join(), query).toContain(anchor);
    expect.soft(offered(query), query).toBeNull();
  });

  // The Designer's gate on PR 252: a query that gives a page row and no full post match lists the row alone.
  it.each(["options flow", "unusual options", "key levels", "price target"])("%s gives its page row and no partial posts", (query) => {
    const result = search(query, data);
    expect.soft(result.pages.length, query).toBe(1);
    expect.soft(result.posts, query).toEqual([]);
    expect.soft(result.stock, query).toBeNull();
  });

  // R15, Growth's re-test of fcbae0e: inside a several-word fallback, a post on a rarer word comes first.
  it("orders a fallback list by the rarer word, a typed word before a guessed one", () => {
    expect.soft(urls("crash puts")[0]).toBe("/blog/1987-crash-four-sellers");
    expect.soft(urls("inflation data")[0]).toBe("/blog/september-cpi-next-yearly-rate-10-december");
    expect.soft(urls("inflation data")).toContain("/blog/fed-decision-two-year-above-forecast");
    expect.soft(urls("fomc metting")[0]).toBe("/blog/fed-dot-plot-record");
    expect.soft(urls("fed meeting")[0]).toBe("/blog/fed-dot-plot-record");
    expect.soft(urls("earnings play")[0]).toBe("/blog/earnings-this-week-micron-oracle-nike-accenture");
  });

  // The PM's re-read of fcbae0e, if cheap: a known real word is never corrected ("block" is not "black").
  it("does not correct a word that finds a post on its own", () => {
    expect.soft(urls("selling calls")).toContain("/blog/early-assignment-before-dividend");
    expect.soft(search("selling calls", data).words).toContain("calls");
  });

  it("does not correct a known real word", () => {
    expect.soft(search("block trade", data).words).not.toContain("black");
    expect.soft(search("block trade", data).fixed).toBe(false);
  });

  // The PM's re-read of fcbae0e: a popular stock named by a plain word right before "earnings" or "options".
  it.each([
    ["hood earnings", "HOOD"], ["coin earnings", "COIN"], ["arm earnings", "ARM"], ["snow earnings", "SNOW"], ["shop earnings", "SHOP"],
    ["dis earnings", "DIS"], ["ba earnings", "BA"], ["ge earnings", "GE"], ["cat earnings", "CAT"], ["dash earnings", "DASH"],
    ["spot earnings", "SPOT"], ["plug options", "PLUG"], ["robinhood earnings", "HOOD"], ["snowflake earnings", "SNOW"],
    ["snap earnings", "SNAP"], ["target earnings", "TGT"], ["now earnings", "NOW"], ["gap earnings", "GAP"],
  ])("%s offers %s", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  it.each([
    "open interest", "low iv", "cash secured put", "key levels", "gap up", "cost basis", "net debit", "all time high", "earnings play", "price target", "bull put spread", "options flow", "unusual options", "best options strategy",
    // The PM's and the Architect's qualifier rows, and the Designer's: a word before "earnings" or "options" that is not on `cue`.
    "next earnings", "next earnings date", "post earnings", "post earnings drift", "good earnings", "real earnings", "beat earnings", "fast earnings",
    "tech earnings", "big tech earnings", "pre earnings", "call options", "stock options", "weekly options", "best options", "trade options", "real options", "hot options",
  ])(
    "%s still offers no stock",
    (query) => {
      expect(offered(query)).toBeNull();
    },
  );

  // Growth's re-test of 8e0102f: a title that holds the word beats rarity; a guarded word still finds its posts.
  it("leads with the posts whose titles hold the reader's word, and keeps a guarded word's posts", () => {
    const EARN = /^\/blog\/earnings-/;
    for (const q of ["earnings date", "aapl earnings date", "amd earnings date", "earnings today", "earnings season", "earnings play"]) expect.soft(urls(q)[0], q).toMatch(EARN);
    expect.soft(urls("inflation data")[0]).toBe("/blog/september-cpi-next-yearly-rate-10-december");
    for (const q of ["half kelly", "full kelly", "kelly fraction"]) expect.soft(urls(q)[0], q).toBe("/blog/kelly-rule-bet-size");
    expect.soft(urls("gap fill")[0]).toBe("/blog/play/guess-the-gap");
    for (const q of ["half kelly", "kelly fraction", "gap fill", "target price", "gold price", "block trade", "cost basis", "net debit"]) expect.soft(offered(q), q).toBeNull();
    // The Designer's 7.3 R12 (e7ac5fdb6): a generic word alone does not fill a list.
    for (const q of ["stock split", "why is my stock down", "block trade"]) expect.soft(urls(q), q).toEqual([]);
  });

  // The Designer's (c) ruling (7.3 R5, d93864f3b): with two or more words, the first post's title must hold them all.
  it.each([
    ["jensen huang", "NVDA"],
    ["michael burry", "PLTR"],
    ["free cash flow", "ORCL"],
    ["legal risk", "C"],
    ["survival data", "SMMT"],
    ["put options", null],
    ["net earnings", null],
    ["top earnings", null],
    ["bank earnings", null],
    ["fcf", null],
    ["burry", "PLTR"],
  ])("%s offers %s", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  // R12b: a run that starts or ends on filler names a stock only as a company's whole name.
  it.each([
    ["best buy", "BBY"],
    ["best buy earnings", "BBY"],
    ["the boeing", "BA"], // "the boeing" names nothing; "boeing" alone does
    ["how is apple", "AAPL"],
  ])("%s offers %s", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  // R13: the dictionary sweep is plain, less Growth's keep list; the PM's must-offer rows are fixed points on it.
  it("keeps the words a trader means as the company off plain", () => {
    const plain = new Set(data.words.plain);
    for (const w of KEEP) expect.soft(plain.has(w), w).toBe(false);
    for (const w of ["apple", "meta", "spy", "mu", "visa", "tesla", "google", "nvidia"]) expect.soft(KEEP, w).toContain(w);
    for (const [query, stock] of [["apple earnings", "AAPL"], ["tesla earnings", "TSLA"], ["meta options", "META"], ["visa earnings", "V"], ["mu earnings", "MU"], ["spy puts", "SPY"]])
      expect.soft(offered(query), query).toBe(stock);
    for (const w of ["strategy", "target", "block", "box", "cat", "open"]) expect.soft(offered(`${w} setup`), w).toBeNull();
  });

  it.each(["strategy", "best options strategy", "wheel strategy", "unusual options", "unusual", "price target", "block trade", "box spread", "open interest"])(
    "%s offers no stock",
    (query) => {
      expect(offered(query)).toBeNull();
    },
  );

  it("still offers the stock a query names, with posts on its other words", () => {
    expect.soft(offered("tsla fed meeting")).toBe("TSLA");
    expect.soft(urls("tsla fed meeting")).toContain("/blog/fed-dot-plot-record");
    expect.soft(offered("$mstr")).toBe("MSTR");
    expect.soft(offered("mstr")).toBe("MSTR");
    expect.soft(offered("visa")).toBe("V");
    expect.soft(offered("strategy inc")).toBe("MSTR");
    expect.soft(offered("target corp")).toBe("TGT");
  });

  it("matches nothing on filler alone, nor on a trading word that is a symbol alone", () => {
    expect.soft(urls("why does it work")).toEqual([]);
    // A guarded word still finds its posts; it only names no stock (Growth's re-test of 8e0102f).
    expect.soft(search("open gap", data).stock).toBeNull();
  });
});

// Growth's re-test of 48c9883 (Decision 5, R12; build reference 7.3 R12): held over every post published today. A
// word that lists posts alone still lists them with a word nothing matches before or after it, a word naming a stock
// included ("rut", "spx"). The exceptions are a word on `plain` or `everyday` off `topic` ("stock", "real", and
// "silence", a company's name on `plain`), and a word that is a page row. A new post whose subject is such a word shows up here only once it is on `topic`.
describe("a word that lists posts alone keeps them beside a word nothing matches", () => {
  const today = publishedPosts(all.map((p) => ({ ...p, publishAt: p.data.publishAt })), new Date());
  const live = searchData({ posts: buildRows({ posts: today, playables: PLAYABLES, symbols: symbolIndex.symbols }), symbols: symbolIndex.symbols });
  const guarded = new Set([...live.words.plain, ...live.words.everyday]);
  const common = (w) => guarded.has(w) && !live.words.topic.includes(w);
  const vocab = [...new Set(live.posts.flatMap((row) => row.m.split(" ")))].filter((w) => /^[a-z0-9]{2,}$/.test(w));
  const swept = [];
  const lost = [];
  for (const w of vocab) {
    const alone = search(w, live);
    if (!alone.posts.length || alone.pages.length || common(w)) continue;
    swept.push(w);
    for (const q of [`${w} qqxqz`, `qqxqz ${w}`]) {
      const found = new Set(search(q, live).posts.map((p) => p.u));
      const missing = alone.posts.filter((p) => !found.has(p.u)).map((p) => p.u);
      if (missing.length) lost.push([q, missing]);
    }
  }

  it("holds for every word that lists posts alone, in either order", () => {
    expect(swept.length).toBeGreaterThan(100);
    expect(swept).toEqual(expect.arrayContaining(["theta", "vega", "dte", "coin", "path", "kelly", "gap", "max", "rut", "spx"]));
    expect(lost).toEqual([]);
  });

  it("leaves out only the plain words off topic, which show the topics beside a word nothing matches", () => {
    for (const w of ["stock", "trade", "price", "news", "real", "top"]) expect.soft(common(w), w).toBe(true);
    for (const q of ["stock split", "why is my stock down", "block trade", "gold price", "cost basis", "real estate", "top gainers", "low float", "beat estimates", "live price", "net debit"])
      expect.soft(search(q, live).posts, q).toEqual([]);
    expect.soft(urls("max pain").length).toBeGreaterThan(0);
  });

  it("reads Growth's eight rows as the word alone does", () => {
    const OVERNIGHT = "/blog/tools/overnight-call";
    for (const q of ["theta gang", "theta burn", "positive theta", "45 dte", "dte meaning"]) expect.soft(urls(q), q).toContain(OVERNIGHT);
    for (const q of ["long vega", "vega exposure", "vega risk"]) expect.soft(urls(q), q).toContain("/blog/iv-crush-call-before-earnings");
    expect.soft(urls("coin toss")).toEqual(expect.arrayContaining(["/blog/kelly-rule-bet-size", "/blog/play/coin"]));
    expect.soft(urls("path dependent")).toContain("/blog/play/choose-your-path-assignment");
  });

  it("offers Citigroup for citi beside any word, and finds the assignment game for a sold put", () => {
    for (const q of ["citi", "citi stock", "citi earnings", "citi qqxqz"]) expect.soft(offered(q), q).toBe("C");
    for (const q of ["selling puts", "sold a put"]) expect.soft(urls(q)[0], q).toBe("/blog/play/choose-your-path-assignment");
  });
});

// The PM's cue words (#4725, "PM: not yet, on 48c9883"): stock, shares, calls and puts join earnings and options.
describe("a cue word before stock, shares, calls or puts names its stock", () => {
  it.each([
    ["hood stock", "HOOD"], ["coin stock", "COIN"], ["arm stock", "ARM"], ["snow stock", "SNOW"], ["shop stock", "SHOP"],
    ["dis stock", "DIS"], ["cat stock", "CAT"], ["snap stock", "SNAP"], ["snowflake stock", "SNOW"], ["hood shares", "HOOD"],
    ["hood calls", "HOOD"], ["coin puts", "COIN"], ["delta stock", "DAL"], ["zoom stock", "ZM"], ["alphabet stock", "GOOGL"],
    ["intel stock", "INTC"],
  ])("%s offers %s", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  it.each(["best stock", "penny stock", "growth stock", "meme stock", "short stock", "covered calls", "long calls", "selling puts", "naked puts", "cash secured puts", "buying calls"])(
    "%s offers none",
    (query) => {
      expect(offered(query)).toBeNull();
    },
  );
});

// Growth's re-test of f8eafcb: a page phrase no longer hides the posts on the query's other words. They are looked
// up as in R12 (a word on `plain` or `everyday` off `topic` does not count alone) and come before the page row; a
// phrase that is the whole query is its row alone.
describe("the words outside a page phrase are still looked up", () => {
  const OUTLOOK = "/how-our-analysis-works?utm_source=blog&utm_medium=search#s-projected-prices";
  it.each([
    ["fed outlook", "/blog/fed-dot-plot-record", OUTLOOK],
    ["earnings outlook", "/blog/earnings-this-week-micron-oracle-nike-accenture", OUTLOOK],
    ["oil forecast", "/blog/weekly-oil-report-adjustment", OUTLOOK],
    ["oil price target", "/blog/weekly-oil-report-adjustment", OUTLOOK],
    ["burry portfolio", "/blog/13f-burry-palantir-puts", "/your-portfolio?utm_source=blog&utm_medium=search"],
  ])("%s lists its posts first, then the page row", (query, post, page) => {
    const result = search(query, data);
    expect.soft(result.posts.map((p) => p.u)).toContain(post);
    expect.soft(result.pages.map((p) => p.u)).toContain(page);
    expect.soft(result.via).toBe("some");
    expect.soft(result.stock).toBeNull();
  });

  // The PM's rows of the same class (#4725, "PM: not yet, on f8eafcb"): a page row never replaces posts.
  it.each([
    ["fed support", "/blog/fed-dot-plot-record"],
    ["oil resistance", "/blog/weekly-oil-report-adjustment"],
    ["earnings rsi", "/blog/earnings-this-week-micron-oracle-nike-accenture"],
    ["kelly portfolio", "/blog/kelly-rule-bet-size"],
    ["earnings app", "/blog/earnings-this-week-micron-oracle-nike-accenture"],
    ["fed pricing", "/blog/fed-dot-plot-record"],
    ["earnings insiders", "/blog/earnings-this-week-micron-oracle-nike-accenture"],
  ])("%s lists its posts, then the page row", (query, post) => {
    const result = search(query, data);
    expect.soft(result.posts.map((p) => p.u)).toContain(post);
    expect.soft(result.pages.length).toBe(1);
    expect.soft(result.stock).toBeNull();
  });

  it("fed outlook leads with a Fed post", () => {
    expect(urls("fed outlook")[0]).toMatch(/^\/blog\/fed-/);
  });

  it("today, tomorrow, tonight and latest are filler: options flow today is its row alone, earnings today the earnings posts", () => {
    expect.soft(search("options flow today", data).posts).toEqual([]);
    expect.soft(search("options flow today", data).pages.length).toBe(1);
    expect.soft(urls("earnings today")[0]).toBe(WEEK);
    expect.soft(urls("latest earnings")[0]).toBe(WEEK);
  });

  it.each(["unusual options", "options flow", "price target", "key levels", "outlook", "support and resistance", "stock forecast", "app store", "our pricing", "connect broker"])(
    "%s is its page row alone",
    (query) => {
      const result = search(query, data);
      expect.soft(result.posts).toEqual([]);
      expect.soft(result.pages.length).toBe(1);
    },
  );

  it("still offers a stock beside a page phrase", () => {
    expect(offered("nvda outlook")).toBe("NVDA");
  });
});

// The PM's re-test of a7a305d: a query that is exactly a traded symbol never offers another company, and one that is no
// plain or everyday word offers its own, alone and before a cue word, whatever longer words the posts hold. Held over
// every symbol in the file, so a later post that says "back" cannot make "bac" offer NVDA. An alias is the reader's
// word for its target ("coke" is Coca-Cola), so it is left out.
describe("a symbol typed alone offers itself or nothing, never another company", () => {
  const aliased = new Set(data.aliases.map(([k]) => k));
  const other = [];
  for (const [symbol] of data.symbols) {
    const w = symbol.toLowerCase();
    if (!/^[a-z]{1,5}$/.test(w) || aliased.has(w)) continue;
    const offer = offered(w);
    if (offer && offer !== symbol) other.push([w, offer]);
  }

  it("holds for every symbol in the file", () => {
    expect(data.symbols.length).toBeGreaterThan(5000);
    expect(other).toEqual([]);
  });

  it.each([["bac", "BAC"], ["nsc", "NSC"], ["docu", "DOCU"], ["nee", "NEE"], ["etn", "ETN"], ["carr", "CARR"], ["lin", "LIN"], ["dia", "DIA"], ["bac stock", "BAC"], ["bac earnings", "BAC"], ["amd earnings", "AMD"], ["$bac", "BAC"], ["bank of america", "BAC"], ["docusign", "DOCU"], ["eaton", "ETN"], ["linde", "LIN"]])(
    "%s offers %s",
    (query, stock) => {
      expect(offered(query)).toBe(stock);
    },
  );

  // A symbol a trader reads as a word: a country, the oil benchmark, a month (the Architect's advisory on d3a7758).
  it.each(["net", "open", "key", "fcf", "uk", "uk stock", "wti", "wti stock", "jan", "nov", "dec"])("%s offers no other company", (query) => {
    expect(offered(query)).toBeNull();
  });

  it("still lists the posts a symbol matches, and fcf the free cash flow post", () => {
    expect.soft(urls("bac")).toContain(HUANG);
    expect.soft(urls("fcf")).toContain(ORACLE);
  });
});

// Growth's re-test of 903ce84: fcf and wti went on `plain` so they name no stock, and with that lost their post beside
// another word. They are blog subjects, so they are on `topic` too.
describe("a subject word on plain keeps its post beside another word", () => {
  it.each([
    ["fcf stock", ORACLE],
    ["fcf qqxqz", ORACLE],
    ["fcf yield", ORACLE],
    ["wti qqxqz", "/blog/oil-below-zero-april-2020"],
  ])("%s lists %s, with no stock", (query, post) => {
    expect.soft(urls(query)).toContain(post);
    expect.soft(offered(query)).toBeNull();
  });
});

// The PM's ruling on 903ce84 (#4725, "One list-only PR closes it"): which words typed alone offer no stock, and which
// keep theirs. A word on `everyday` never names a company alone; `$` before it still does.
describe("the PM's list of words that offer no stock, and of words that keep theirs", () => {
  const KEY_LEVELS = "/how-our-analysis-works?utm_source=blog&utm_medium=search#s-technicals-and-levels";
  it.each(["exp", "exp date", "beta", "ttm", "sma", "ema", "gas", "auto", "house", "pop", "edge", "steel", "good", "luck", "safe", "job", "rent", "loan", "well", "life", "love", "post", "am", "has", "calc", "hello", "bid", "pump", "pct"])(
    "%s offers no stock",
    (query) => {
      expect(offered(query)).toBeNull();
    },
  );

  it.each(["sma", "ema", "rsi"])("%s is the Key levels row", (query) => {
    expect(search(query, data).pages.map((p) => p.u)).toEqual([KEY_LEVELS]);
  });

  it.each([["ai", "AI"], ["btc", "BTC"], ["eth", "ETH"], ["gold", "GOLD"], ["corn", "CORN"], ["bull", "BULL"], ["cat", "CAT"], ["dd", "DD"], ["hodl", "HODL"], ["delta", "DAL"], ["coke", "KO"], ["hood", "HOOD"], ["arm", "ARM"], ["snow", "SNOW"], ["snap", "SNAP"], ["visa", "V"], ["zoom", "ZM"]])(
    "%s keeps offering %s",
    (query, stock) => {
      expect(offered(query)).toBe(stock);
    },
  );

  it.each([["$good", "GOOD"], ["$exp", "EXP"], ["$post", "POST"], ["$beta", "BETA"], ["$sma", "SMA"]])("%s still offers %s", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });
});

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
    ["fcf", "ORCL", [ORACLE], "query"],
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
    ["bank of montreal", "BMO", [], null],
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

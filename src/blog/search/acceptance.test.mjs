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
import { buildRows } from "./index.mjs";
import { companyName, search } from "./match.mjs";

const DIR = join(process.cwd(), "src/content/blog");
const all = readdirSync(DIR).map((file) => {
  const { frontmatter, content } = parseFrontmatter(readFileSync(join(DIR, file), "utf8"));
  return { id: file.replace(/\.md$/, ""), body: content, data: postSchema.parse(frontmatter) };
});
const corpus = publishedPosts(all.map((p) => ({ ...p, publishAt: p.data.publishAt })), new Date("2026-12-17T00:00:00-05:00"));
const data = { posts: buildRows({ posts: corpus, playables: PLAYABLES, symbols: symbolIndex.symbols }), symbols: symbolIndex.symbols };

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
  it.each(["oil", "fed", "short", "call", "iv", "IV crush", "assignment", "dividends", "straddle", "market", "stock", "growth", "price", "news", "free", "value"])("%s offers no stock", (query) => {
    expect(offered(query)).toBeNull();
  });

  it.each([["apple", "AAPL"], ["home depot", "HD"], ["palantir", "PLTR"], ["micron", "MU"], ["$c", "C"], ["on", "ON"]])("%s names one company", (query, stock) => {
    expect(offered(query)).toBe(stock);
  });

  // Real names several symbols share, or that a reader writes with an apostrophe or a legal ending.
  it.each([["jpmorgan", "JPM"], ["JPMorgan Chase", "JPM"], ["target", "TGT"], ["block", "XYZ"], ["bank of montreal", "BMO"], ["shell", "SHEL"], ["McDonald's", "MCD"], ["Oracle Corp", "ORCL"]])(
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

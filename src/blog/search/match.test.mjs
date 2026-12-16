/**
 * The matching rules (ADR 1197 Decision 5) and the row builder, on small made-up data. The acceptance queries over
 * the real posts are in acceptance.test.mjs.
 */
import { describe, expect, it } from "vitest";
import { buildRows } from "./index.mjs";
import { companyName, marks, namesSymbol, normalize, search } from "./match.mjs";

const symbols = [
  ["NVDA", "NVIDIA CORP"],
  ["ORCL", "ORACLE CORP"],
  ["TSLA", "Tesla, Inc."],
];
const post = (id, publishAt, over = {}, body = "") => ({
  id,
  body,
  data: { title: id, description: "A description long enough.", publishAt, topic: "earnings", ...over },
});
const data = (posts, playables = []) => ({ posts: buildRows({ posts, playables, symbols }), symbols });
const found = (q, d) => search(q, d).posts.map((p) => p.u.split("/").pop());

describe("normalize", () => {
  it("drops case, a leading $, possessives, curly quotes and punctuation", () => {
    expect.soft(normalize("$NVDA")).toBe("nvda");
    expect.soft(normalize("The CEO’s 8-K")).toBe("the ceo 8k"); // a form number is one word however it is typed
    expect.soft(normalize("  S&P   500 ")).toBe("sp 500");
    expect.soft(normalize("ＮＶＤＡ")).toBe("nvda");
    expect.soft(normalize("—  !")).toBe("");
  });
});

describe("the rows", () => {
  it("take the h2 headings, the topic label, the terms, the symbol and its SEC name without the suffix, never the body", () => {
    const [row] = data([post("a", "2026-10-12T07:00:00-04:00", { stocks: ["NVDA"], terms: ["fcf"] }, "## Pin risk\n\nsecretbodyword\n\n### Deeper\n")]).posts;
    const w = row.m.split(" ");
    for (const word of ["pin", "risk", "earnings", "fcf", "nvda", "nvidia"]) expect.soft(w, word).toContain(word);
    for (const word of ["secretbodyword", "deeper", "corp"]) expect.soft(w, word).not.toContain(word);
    expect.soft(row).toMatchObject({ u: "/blog/a", t: "a", d: "2026-10-12", k: "post", c: "earnings", s: ["NVDA"] });
    expect.soft(new Set(w).size).toBe(w.length);
  });

  it("are newest first, games and tools among the posts, dated in New York", () => {
    const tool = { path: "/blog/tools/t", kind: "tool", title: "t", description: "d", topic: "earnings", updatedAt: "2026-10-13T01:00:00Z" };
    const d = data([post("old", "2026-10-01T07:00:00-04:00"), post("new", "2026-10-20T07:00:00-04:00")], [tool]);
    expect(d.posts.map((r) => [r.u, r.k, r.d])).toEqual([
      ["/blog/new", "post", "2026-10-20"],
      ["/blog/tools/t", "tool", "2026-10-12"],
      ["/blog/old", "post", "2026-10-01"],
    ]);
  });
});

describe("a query", () => {
  const d = data([
    post("dividend", "2026-10-01T07:00:00-04:00", { title: "An early call on the dividend" }),
    post("ratio", "2026-10-02T07:00:00-04:00", { terms: ["exchange ratio"] }),
    post("tax", "2026-10-03T07:00:00-04:00", { terms: ["tax lot"] }),
  ]);

  it("matches word beginnings, every word of it, with a plural ignored", () => {
    expect.soft(found("divid", d)).toEqual(["dividend"]);
    expect.soft(found("dividends", d)).toEqual(["dividend"]);
    expect.soft(found("taxes", d)).toEqual(["tax"]);
    expect.soft(found("rates", d)).toEqual([]); // not "ratio"
    expect.soft(found("early dividend", d)).toEqual(["dividend"]);
    expect.soft(found("early ratio", d)).toEqual(["ratio", "dividend"]); // each matches one word (R12)
    expect.soft(found("vidend", d)).toEqual([]); // never inside a word
    expect.soft(found("ividend", d)).toEqual(["dividend"]); // one letter dropped (R7)
  });

  it("finds nothing for an empty box", () => {
    for (const q of ["", "  ", "$"]) expect.soft(search(q, d), q).toMatchObject({ open: false, words: [], posts: [], stock: null, via: null });
    expect.soft(search("??", d)).toMatchObject({ open: true, words: [], posts: [], stock: null, via: null });
  });

  it("ranks a declared symbol, then a company name, then the title, then the rest, newest first within each", () => {
    const r = data([
      post("in-terms", "2026-10-09T07:00:00-04:00", { terms: ["oracle"] }),
      post("oracle-title", "2026-10-08T07:00:00-04:00", { title: "Oracle, the cash" }),
      post("by-name", "2026-10-07T07:00:00-04:00", { stocks: ["ORCL"] }),
      post("oracle-title-new", "2026-10-10T07:00:00-04:00", { title: "Oracle again" }),
    ]);
    expect.soft(found("oracle", r)).toEqual(["by-name", "oracle-title-new", "oracle-title", "in-terms"]);
    const s = data([post("name-only", "2026-10-09T07:00:00-04:00", { terms: ["orcl"] }), post("declared", "2026-10-01T07:00:00-04:00", { stocks: ["ORCL"], title: "Cash" })]);
    expect.soft(found("orcl", s)).toEqual(["declared", "name-only"]);
  });
});

describe("the one stock to offer", () => {
  const list = [
    ["AAPI", "Apple iSports Group, Inc."],
    ["AAPL", "Apple Inc."],
    ["GOOG", "Alphabet Inc."],
    ["GOOGL", "Alphabet Inc."],
    ["HD", "HOME DEPOT, INC."],
    ["MU", "MICRON TECHNOLOGY INC"],
    ["AAA", "American Alpha Corp"],
    ["AAB", "American Beta Corp"],
    ["F", "Ford Motor Co"],
    ["ON", "ON SEMICONDUCTOR CORP"],
    ["COST", "COSTCO WHOLESALE CORP /NEW"],
  ];
  const stock = (q, posts = []) => search(q, { posts, symbols: list }).stock?.[0] ?? null;

  it("is an exact symbol first", () => {
    expect.soft(stock("hd")).toBe("HD");
    expect.soft(stock("$hd")).toBe("HD");
    expect.soft(stock("on")).toBe("ON");
    expect.soft(stock("$f")).toBe("F");
    expect.soft(stock("f")).toBeNull(); // one character needs the $
  });

  it("else a company's whole name, without its legal endings", () => {
    expect.soft(stock("apple")).toBe("AAPL"); // not Apple iSports
    expect.soft(stock("Home Depot")).toBe("HD");
    expect.soft(stock("costco wholesale")).toBe("COST");
    expect.soft(stock("alphabet")).toBe("GOOG"); // two share classes: the shortest symbol
    expect.soft(stock("alphabet", [{ s: ["GOOGL"], m: "", t: "" }])).toBe("GOOGL"); // or the one a post is about
  });

  it("else the leading whole words of exactly one company, and never part of a word", () => {
    expect.soft(stock("micron")).toBe("MU");
    expect.soft(stock("ford")).toBe("F");
    expect.soft(stock("american")).toBeNull(); // two companies begin that way
    expect.soft(stock("micro")).toBeNull();
    expect.soft(stock("home dep")).toBe("HD"); // "home" alone names it; the reader is still typing
    expect.soft(stock("depot")).toBeNull();
  });
});

describe("names and marks", () => {
  it("shows a company's name without the legal endings, in the SEC's letters", () => {
    expect.soft(companyName("HOME DEPOT, INC.")).toBe("HOME DEPOT");
    expect.soft(companyName("Tesla, Inc.")).toBe("Tesla");
    expect.soft(companyName("COSTCO WHOLESALE CORP /NEW")).toBe("COSTCO WHOLESALE");
    expect.soft(companyName("FIRST COMMONWEALTH FINANCIAL CORP /PA/")).toBe("FIRST COMMONWEALTH FINANCIAL");
    expect.soft(companyName("Lumentum Holdings Inc.")).toBe("Lumentum");
    expect.soft(companyName("JPMORGAN CHASE & CO")).toBe("JPMORGAN CHASE");
    expect.soft(companyName("Merck & Co., Inc.")).toBe("Merck");
    expect.soft(companyName("Example and Co")).toBe("Example");
    expect.soft(companyName("Example Island")).toBe("Example Island"); // ends in "and", and is a whole word
  });

  it("marks whole matched words and leaves the text as it was", () => {
    const pieces = marks("Oracle’s dividend: a call", ["oracle", "dividends", "a"]);
    expect.soft(pieces).toEqual([["Oracle’s", true], [" ", false], ["dividend", true], [": a call", false]]);
    expect.soft(pieces.map(([p]) => p).join("")).toBe("Oracle’s dividend: a call");
  });

  it("knows when the query named a post's symbol", () => {
    expect.soft(namesSymbol(["nvda"], "NVDA", "NVIDIA CORP")).toBe(true);
    expect.soft(namesSymbol(["nvidia"], "NVDA", "NVIDIA CORP")).toBe(true);
    expect.soft(namesSymbol(["c"], "C", "CITIGROUP INC")).toBe(true);
    expect.soft(namesSymbol(["cash"], "NVDA", "NVIDIA CORP")).toBe(false);
  });
});

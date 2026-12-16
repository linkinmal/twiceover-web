/**
 * The two search keys of a post's front matter, `stocks` and `terms` (ADR 1197 Decision 1): one quoted line each,
 * comma-separated, checked at build. Optional until the box ships.
 */
import { describe, expect, it } from "vitest";
import { TICKER_PATTERN } from "../../../worker/index.js";
import { postSchema } from "../schema.mjs";
import { STOCK_PATTERN, readStocks, readTerms } from "./keys.mjs";

const post = (over) => ({
  title: "Why a call can lose money on the day the stock jumps",
  description: "A call's price holds a guess about how far the stock will move. When the guess is spent, the price falls.",
  publishAt: "2026-10-12T07:00:00-04:00",
  topic: "option-math",
  lens: "concept",
  build: "text-led",
  look: "house",
  sources: "Brady Report 1988; NYSE",
  stocks: "",
  terms: "",
  ...over,
});
const listed = new Set(["NVDA", "ORCL", "MU", "NKE", "ACN", "AVGO", "ADBE", "COST", "CIEN"]);

describe("stocks", () => {
  it("reads a comma-separated line, and an empty line as no stock", () => {
    expect.soft(readStocks("NVDA, ORCL", listed)).toEqual({ ok: true, entries: ["NVDA", "ORCL"] });
    expect.soft(readStocks("NVDA", listed)).toEqual({ ok: true, entries: ["NVDA"] });
    expect.soft(readStocks("", listed)).toEqual({ ok: true, entries: [] });
  });

  it("names a symbol that is not in the site's symbol index, and how to refresh the index", () => {
    const r = readStocks("NVDA, ZZQX", listed);
    expect.soft(r.ok).toBe(false);
    expect.soft(r.reason).toContain("ZZQX");
    expect.soft(r.reason).toContain("npm run symbol-index:generate");
  });

  it("refuses a shape that is not a symbol, without repeating the text", () => {
    for (const bad of ["nvda", "$NVDA", "NVDA ORCL", "BRK.B", "<b>", "NVDA,", ",NVDA", "NVDA,,ORCL", " "]) {
      const r = readStocks(bad, listed);
      expect.soft(r.ok, bad).toBe(false);
      expect.soft(r.reason, bad).not.toContain("<");
    }
  });

  it("refuses a repeat and a ninth symbol", () => {
    expect.soft(readStocks("MU, MU", listed).ok).toBe(false);
    expect.soft(readStocks("NVDA, ORCL, MU, NKE, ACN, AVGO, ADBE, COST", listed).ok).toBe(true);
    expect.soft(readStocks("NVDA, ORCL, MU, NKE, ACN, AVGO, ADBE, COST, CIEN", listed).ok).toBe(false);
  });

  it("is the pattern the Worker forwards a ticker by, so a declared symbol can always be analyzed", () => {
    expect(STOCK_PATTERN.source).toBe(TICKER_PATTERN.source);
  });
});

describe("terms", () => {
  it("reads up to twelve entries of 2 to 40 characters, punctuation and all", () => {
    expect.soft(readTerms("iv crush, 8-k, t+1, 5:30 pm exercise deadline")).toEqual({ ok: true, entries: ["iv crush", "8-k", "t+1", "5:30 pm exercise deadline"] });
    expect.soft(readTerms("")).toEqual({ ok: true, entries: [] });
    expect.soft(readTerms(Array.from({ length: 12 }, (_, i) => `term ${i}`).join(", ")).ok).toBe(true);
  });

  it("refuses a thirteenth entry, a one-character or 41-character entry, an empty entry and markup", () => {
    for (const bad of [Array.from({ length: 13 }, (_, i) => `term ${i}`).join(", "), "a", "x".repeat(41), "fcf,", "fcf,, capex", "<b>fcf</b>"]) {
      expect.soft(readTerms(bad).ok, bad).toBe(false);
    }
    expect.soft(readTerms("x".repeat(40)).ok).toBe(true);
  });
});

describe("in the post schema", () => {
  it("is on every post, \"\" for none, and parsed to lists", () => {
    expect.soft(postSchema.safeParse(post()).data).toMatchObject({ stocks: [], terms: [] });
    for (const key of ["stocks", "terms"]) {
      const without = post();
      delete without[key];
      expect.soft(postSchema.safeParse(without).success, `${key} absent`).toBe(false);
    }
    const r = postSchema.safeParse(post({ stocks: "NVDA", terms: "iv, implied volatility" }));
    expect.soft(r.data?.stocks).toEqual(["NVDA"]);
    expect.soft(r.data?.terms).toEqual(["iv", "implied volatility"]);
  });

  it("checks symbols against the committed symbol index, so a delisted name fails the post's own build", () => {
    expect.soft(postSchema.safeParse(post({ stocks: "NVDA, TSLA" })).success).toBe(true);
    const r = postSchema.safeParse(post({ stocks: "XIV" }));
    expect.soft(r.success).toBe(false);
    expect.soft(r.error?.issues[0].path).toEqual(["stocks"]);
    expect.soft(r.error?.issues[0].message).toContain("XIV");
  });

  it("must be a quoted line, not a list", () => {
    expect.soft(postSchema.safeParse(post({ stocks: ["NVDA"] })).success).toBe(false);
    expect.soft(postSchema.safeParse(post({ terms: ["iv"] })).success).toBe(false);
  });
});

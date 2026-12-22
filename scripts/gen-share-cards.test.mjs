/** The pictures for a shared /go/try link (stock-analyst-platform#4594). */
import { describe, expect, it } from "vitest";
import { TICKER_PATTERN } from "../worker/index.js";
import { cardColours, cardPng, cardSvg, listedSymbols, symbolSize } from "./gen-share-cards.mjs";

const colours = cardColours();

describe("the share card", () => {
  it("takes its colours from the site's tokens", () => {
    expect(colours).toEqual({ field: "#23436F", paper: "#F7F3EA", white: "#FFFFFF", gold: "#F3E5C3", ink: "#211D17" });
  });

  it("is a 1200 by 630 PNG, with a symbol and without", () => {
    for (const symbol of ["NVDA", null]) {
      const png = cardPng(symbol, colours);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    }
  });

  it("keeps the longest symbol inside the middle 630 pixels, which is all a square crop keeps", () => {
    // IBM Plex Mono advances 0.6 em a character; the "$" is one of them.
    for (const symbol of ["F", "NVDA", "GOOGL", "WWWWWW"]) {
      expect((symbol.length + 1) * 0.6 * symbolSize(symbol), symbol).toBeLessThanOrEqual(630);
    }
  });

  it("says what the Designer drew, and nothing that can go out of date", () => {
    const svg = cardSvg("JPM", colours);
    expect([...svg.matchAll(/>([^<>]+)<\/text>/g)].map((m) => m[1])).toEqual(["TwiceOver", "$JPM", "Our projected prices", "2 weeks", "3 months", "6 months"]);
  });

  it("draws nothing but a symbol", () => {
    for (const bad of ["a<b", "nvda", "TOOLONGX", "BRK.B"]) expect(() => cardSvg(bad, colours), bad).toThrow(/not a symbol/);
  });

  it("draws one for every listed symbol", () => {
    const symbols = listedSymbols();
    expect(symbols.length).toBeGreaterThan(9000);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols.every((s) => TICKER_PATTERN.test(s))).toBe(true);
    // With the site's own files the set stays under the host's 20,000 files a version.
    expect(symbols.length).toBeLessThan(18000);
  });
});

/** The pictures for a shared /go/try link (stock-analyst-platform#4594). */
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import { TICKER_PATTERN } from "../worker/index.js";
import { cardPath } from "../worker/share-card.js";
import { LANE_LIMITS, cardColours, cardPng, cardSvg, fontFiles, listedSymbols, symbolSize } from "./gen-share-cards.mjs";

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

  it("is not drawn when a font is not there, where it would have no words", () => {
    expect(() => fontFiles(join(tmpdir(), "no-fonts-here"))).toThrow(/a share card font is not there/);
    expect(fontFiles()).toHaveLength(3);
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

  // The build drew every card and kept every 3 MB frame until GitHub's machine was stopped. 400 kept frames are
  // over 1.2 GB; released as they go, a drawing thread adds a few hundred MB at most.
  it("releases each drawing's memory as it goes", async () => {
    const dist = mkdtempSync(join(tmpdir(), "share-cards-"));
    mkdirSync(join(dist, dirname(cardPath("A"))), { recursive: true });
    const symbols = listedSymbols().slice(0, 400);
    const before = process.memoryUsage.rss();
    let peak = before;
    const sample = setInterval(() => (peak = Math.max(peak, process.memoryUsage.rss())), 20);
    try {
      await new Promise((done, fail) => {
        const worker = new Worker(new URL("./gen-share-cards.mjs", import.meta.url), { resourceLimits: LANE_LIMITS, workerData: { shareCards: { symbols, dist, colours } } });
        worker.on("error", fail);
        worker.on("exit", (code) => (code === 0 ? done() : fail(new Error(`stopped with ${code}`))));
      });
      expect(readdirSync(join(dist, dirname(cardPath("A"))))).toHaveLength(400);
    } finally {
      clearInterval(sample);
      rmSync(dist, { recursive: true, force: true });
    }
    expect((peak - before) / 2 ** 20).toBeLessThan(700);
  }, 60000);

  it("draws one for every listed symbol", () => {
    const symbols = listedSymbols();
    expect(symbols.length).toBeGreaterThan(9000);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols.every((s) => TICKER_PATTERN.test(s))).toBe(true);
    // With the site's own files the set stays under the host's 20,000 files a version.
    expect(symbols.length).toBeLessThan(18000);
  });
});

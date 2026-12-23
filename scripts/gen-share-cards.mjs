#!/usr/bin/env node
/**
 * The pictures for a shared /go/try link (stock-analyst-platform#4594): one per symbol in the symbol list and one
 * with none, into dist/share-card/, after `astro build` (package.json, postbuild). Never committed: about 9,900
 * files. The drawing is the Designer's (share-card.mjs in the design folder); worker/share-card.js names the files.
 * Colours are the site's tokens, fonts the other cards' (scripts/og-fonts).
 *
 *   node scripts/gen-share-cards.mjs [<built site folder, default dist>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, workerData } from "node:worker_threads";
import { Resvg } from "@resvg/resvg-js";
import { TICKER_PATTERN } from "../worker/index.js";
import { cardPath } from "../worker/share-card.js";
import { loadStyleSources } from "./gen-og-cards.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FACES = ["source-serif-4-600.ttf", "source-sans-3-600.ttf", "ibm-plex-mono-700.ttf"];

/** The symbols that get a card: every listed one a link can carry. */
export function listedSymbols() {
  const { symbols } = JSON.parse(readFileSync(join(root, "src/data/symbol-index.json"), "utf8"));
  return symbols.map(([symbol]) => symbol).filter((symbol) => TICKER_PATTERN.test(symbol));
}

export function cardColours(tokens = loadStyleSources().tokens) {
  return {
    field: tokens.get("color-accent-default"),
    paper: tokens.get("color-bg-canvas"),
    white: tokens.get("color-text-on-accent"),
    gold: tokens.get("accent-surface-container"),
    ink: tokens.get("accent-surface-on-surface"),
  };
}

const text = (t, x, y, px, fill, family = "Source Sans 3", weight = 600) =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="'${family}'" font-weight="${weight}" font-size="${px}" fill="${fill}">${t}</text>`;

/** IBM Plex Mono advances 0.6 em a character, so the size follows from the count and the symbol stays inside the
 *  middle 630 px, which is all a square crop keeps. */
export const symbolSize = (symbol) => Math.min(190, Math.floor(590 / ((symbol.length + 1) * 0.6)));

/** The card for a symbol, or with none. Nothing sits below y 482: X draws the page's title over the bottom left. */
export function cardSvg(symbol, c) {
  if (symbol && !TICKER_PATTERN.test(symbol)) throw new Error(`not a symbol: ${symbol}`);
  const serif = (t, y, px) => text(t, 600, y, px, c.white, "Source Serif 4");
  const mark = `<svg x="478" y="50" width="46" height="46" viewBox="0 0 32 32"><rect x="5" y="11" width="22" height="3.4" rx="1.7" fill="${c.paper}"/><rect x="10" y="18" width="17" height="3.4" rx="1.7" fill="${c.paper}" opacity=".55"/></svg>`;
  const horizons = ["2 weeks", "3 months", "6 months"]
    .map((h, i) => `<rect x="${295 + i * 207}" y="398" width="196" height="84" rx="14" fill="${c.gold}"/>${text(h, 393 + i * 207, 455, 44, c.ink)}`)
    .join("");
  const body = symbol
    ? `${text(`$${symbol}`, 600, 262, symbolSize(symbol), c.white, "IBM Plex Mono", 700)}${serif("Our projected prices", 364, 62)}`
    : `${serif("Projected", 230, 112)}${serif("prices", 340, 112)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${c.field}"/>${mark}${text("TwiceOver", 626, 86, 36, c.paper, "Source Serif 4")}${body}${horizons}</svg>`;
}

/** The card's fonts, or no card: without them resvg draws every card with no words and says nothing. */
export function fontFiles(folder = join(root, "scripts/og-fonts")) {
  return FACES.map((face) => {
    const file = join(folder, face);
    if (!existsSync(file)) throw new Error(`a share card font is not there: ${file}`);
    return file;
  });
}

export function cardPng(symbol, colours) {
  return new Resvg(cardSvg(symbol, colours), { font: { loadSystemFonts: false, fontFiles: fontFiles(), defaultFontFamily: "Source Sans 3" } }).render().asPng();
}

/**
 * Each drawing leaves a 3 MB frame in native memory, freed only after V8 has collected its handle and the event
 * loop has turned. A loop that never yields kept all of them, over 30 GB, and GitHub's machine was stopped. So
 * each thread yields after every card, and has a young generation small enough to be collected often.
 */
export const LANE_LIMITS = Object.freeze({ maxYoungGenerationSizeMb: 1 });

export async function draw({ symbols, dist, colours }) {
  for (const symbol of symbols) {
    writeFileSync(join(dist, cardPath(symbol)), cardPng(symbol, colours));
    await new Promise((next) => setImmediate(next));
  }
}

async function main() {
  const dist = resolve(root, process.argv[2] ?? "dist");
  if (!existsSync(dist)) throw new Error(`${dist} is not there: build the site first`);
  mkdirSync(join(dist, dirname(cardPath(null))), { recursive: true });
  const symbols = [null, ...listedSymbols()];
  const colours = cardColours();
  // One drawing takes a few milliseconds and there are thousands, so they are shared out over the machine's cores,
  // four at most: GitHub's runner has four, and memory grows with the number.
  const lanes = Math.min(availableParallelism(), 4);
  const started = Date.now();
  await Promise.all(
    Array.from({ length: lanes }, (_, lane) => {
      const worker = new Worker(new URL(import.meta.url), { resourceLimits: LANE_LIMITS, workerData: { shareCards: { symbols: symbols.filter((_s, i) => i % lanes === lane), dist, colours } } });
      return new Promise((done, fail) => {
        worker.on("error", fail);
        worker.on("exit", (code) => (code === 0 ? done() : fail(new Error(`a drawing thread stopped with ${code}`))));
      });
    }),
  );
  // The time and the peak are printed so that a build's log shows how much of the machine the drawing took.
  const peakMb = Math.round(process.resourceUsage().maxRSS / 1024);
  console.log(`▸ Share cards: ${symbols.length} drawn into ${join(dist, dirname(cardPath(null)))} in ${Math.round((Date.now() - started) / 1000)} s on ${lanes} threads, peak memory ${peakMb} MB`);
}

// A drawing thread. The key says it is one of ours: a test runner loads this file in threads of its own.
if (!isMainThread && workerData?.shareCards) await draw(workerData.shareCards);
else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

#!/usr/bin/env node
/**
 * A shared link's picture (stock-analyst-platform#4594): in the built site, every listed symbol has a 1200 × 630
 * PNG where the Worker looks for it, and there is one with no symbol. The Worker takes a missing picture to mean an
 * unlisted symbol, so a card that was not drawn would be silent without this.
 */
import { closeSync, openSync, readFileSync, readSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TICKER_PATTERN } from "../worker/index.js";
import { cardPath } from "../worker/share-card.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const { symbols } = JSON.parse(readFileSync(join(root, "src/data/symbol-index.json"), "utf8"));
const listed = symbols.map(([symbol]) => symbol).filter((symbol) => TICKER_PATTERN.test(symbol));

/** A PNG says its size in its first chunk: 8 bytes of signature, 8 of chunk head, then width and height. */
function sizeOf(path) {
  const head = Buffer.alloc(24);
  const file = openSync(path, "r");
  try {
    readSync(file, head, 0, 24, 0);
  } finally {
    closeSync(file);
  }
  return head.toString("latin1", 1, 4) === "PNG" ? `${head.readUInt32BE(16)}x${head.readUInt32BE(20)}` : "not a PNG";
}

const bad = [];
for (const symbol of [null, ...listed]) {
  let size;
  try {
    size = sizeOf(join(dist, cardPath(symbol)));
  } catch {
    size = "missing";
  }
  if (size !== "1200x630") bad.push(`${cardPath(symbol)}: ${size}`);
}

if (!listed.length) bad.push("the symbol list is empty");
if (bad.length) {
  console.error(`✗ Share-card pictures (#4594): ${bad.length} wrong.\n  - ${bad.slice(0, 10).join("\n  - ")}`);
  process.exit(1);
}
console.log(`▸ Share-card pictures: ${listed.length} symbols and the one with none, each 1200 × 630.`);

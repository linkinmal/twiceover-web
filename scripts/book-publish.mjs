#!/usr/bin/env node
/**
 * Write src/data/book.json from the book's private ledger (stock-analyst-platform#4707).
 *
 *   node scripts/book-publish.mjs --ledger <path to ai-team/growth/book/ledger.json>
 *
 * The copy step of the public record. It keeps only the rows that are due on today's New York day, using the
 * same calendar and rule the page uses (src/book/record.mjs `bookFile`), so a row that is not due never reaches
 * this public repository. Every other row leaves only its fill date, in `waiting`. There is no way to choose the
 * day: it is the clock's. Growth commits the result in a pull request that touches only src/data/book.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bookFile } from "../src/book/record.mjs";
import { newYorkDay } from "../src/book/trading-days.mjs";

const i = process.argv.indexOf("--ledger");
if (i < 0 || !process.argv[i + 1]) {
  console.error("usage: node scripts/book-publish.mjs --ledger <path to ledger.json>");
  process.exit(2);
}
const ledger = JSON.parse(readFileSync(process.argv[i + 1], "utf8"));
const today = newYorkDay(new Date());
const file = bookFile(ledger, today);
const out = fileURLToPath(new URL("../src/data/book.json", import.meta.url));
writeFileSync(out, JSON.stringify(file, null, 2) + "\n");
console.log(`src/data/book.json as of ${today}: ${file.rows.length} row(s) public, ${file.waiting.length} waiting.`);

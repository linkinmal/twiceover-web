#!/usr/bin/env node
/**
 * Write src/data/book.json from the book's private ledger (stock-analyst-platform#4707).
 *
 *   node scripts/book-publish.mjs --ledger <path to ai-team/growth/book/ledger.json>
 *
 * The copy step of the public record. It keeps only the rows that are due now in New York, using the same
 * calendar and rule the page uses (src/book/record.mjs `bookFile`), so a row that is not due never reaches this
 * public repository. A row still waiting out its ten days leaves only its fill date, in `waiting`. From the
 * ledger's `sameDayFrom` day the file also carries the score, read from score.json beside the ledger. A ledger that
 * lost the switch or moved its day, a first publish whose `sameDayFrom` is already past, or a score that lost a
 * published day, is refused and the file stays as it was. So the first publish runs on the switch day itself. There
 * is no way to choose the day or the hour: they are the clock's. Growth commits the result in a pull request that
 * touches only src/data/book.json.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bookFile, newYorkMoment } from "../src/book/record.mjs";

const i = process.argv.indexOf("--ledger");
if (i < 0 || !process.argv[i + 1]) {
  console.error("usage: node scripts/book-publish.mjs --ledger <path to ledger.json>");
  process.exit(2);
}
const ledger = JSON.parse(readFileSync(process.argv[i + 1], "utf8"));
const series = join(dirname(process.argv[i + 1]), "score.json");
const score = existsSync(series) ? JSON.parse(readFileSync(series, "utf8")).points : [];
const out = fileURLToPath(new URL("../src/data/book.json", import.meta.url));
const now = newYorkMoment(new Date());
const file = bookFile(ledger, now, score, JSON.parse(readFileSync(out, "utf8")));
writeFileSync(out, JSON.stringify(file, null, 2) + "\n");
console.log(`src/data/book.json as of ${now.day}: ${file.rows.length} row(s) public, ${file.waiting.length} waiting${file.score ? `, ${file.score.length} score point(s)` : ""}.`);

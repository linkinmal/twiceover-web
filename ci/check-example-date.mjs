#!/usr/bin/env node
/**
 * The home page's example must not show a date that has passed (stock-analyst-platform#4746).
 *
 * The page draws one real analysis (`src/data/home-read.json`). Its near projection ends ten trading days
 * after it was run; after that day the page shows a price for a date that is over. This check fails once
 * that day has passed, and, with `--due-days N`, already in the N days before it.
 *
 * **It is its own workflow (`.github/workflows/example-date.yml`), not a gate of ci.yml, on purpose.** A
 * gate there would stop every blog post and every scheduled publish the morning after the date, while the
 * live home page went on showing it: the deploy it blocked would not have changed the page. So this goes
 * red where someone looks and holds nothing back.
 *
 *   node ci/check-example-date.mjs [--due-days 3] [--today YYYY-MM-DD] [--file <home-read.json>]
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WHAT_TO_DO =
  "Refresh src/data/home-read.json (lab line 28; the recipe is the header of stock-analyst-platform " +
  "ai-team/growth/tools/home-read-slim.mjs), then run `npm run gen:og-cards` and commit the new share card.";

/** Today where the market is, which is also the clock the read's own day is stated in. */
export const marketDay = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/**
 * @returns {{ ok: boolean, message: string }} not ok once the near date has passed, when it is `dueDays`
 * away or fewer, or when the file does not state one.
 */
export function exampleDate(read, today, dueDays = 0) {
  const ends = read?.outlook?.horizons?.find((h) => h.horizon === "near")?.ends;
  if (!ISO_DAY.test(ends ?? "") || !ISO_DAY.test(today)) {
    return { ok: false, message: `Cannot read the example's near date (got ${ends}, today ${today}). ${WHAT_TO_DO}` };
  }
  const left = dayNumber(ends) - dayNumber(today);
  const example = `The home page's ${read.ticker} example`;
  if (left < 0) return { ok: false, message: `${example} shows a date that has passed: its near projection ended ${ends}. ${WHAT_TO_DO}` };
  if (dueDays > 0 && left <= dueDays) {
    return { ok: false, message: `${example} is due: its near projection ends ${ends}, ${left} day(s) from ${today}. ${WHAT_TO_DO}` };
  }
  return { ok: true, message: `${example}: near projection ends ${ends}, ${left} day(s) from ${today}.` };
}

function main(argv) {
  const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const file = arg("--file") ?? join(dirname(fileURLToPath(import.meta.url)), "..", "src/data/home-read.json");
  const dueDays = Number(arg("--due-days") ?? 0);
  if (!Number.isInteger(dueDays) || dueDays < 0) throw new Error(`--due-days must be a whole number of days, got ${arg("--due-days")}`);
  const { ok, message } = exampleDate(JSON.parse(readFileSync(file, "utf8")), arg("--today") ?? marketDay(), dueDays);
  // `::error::` puts the sentence on the run's own summary, not only in the log.
  console.log(ok ? message : `::error::${message}`);
  if (!ok) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));

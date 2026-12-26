#!/usr/bin/env node
/**
 * The home page's example must not show a date that has passed (stock-analyst-platform#4746).
 *
 * The page draws one real analysis (`src/data/home-read.json`). Each of its projections, and the options range
 * ending with it, leaves the page by itself the day before its date (`src/charts/example.mjs`, ADR 1211
 * Decision 3). Two other dates do not: the expiry the Earnings card's implied move runs through, and the
 * made-up position's. This check reads every date the page still shows. With `--due-days N` it fails from N
 * days before the earliest one, and before the 3-month price leaves, which takes every price with it; without it, once a date
 * has passed. `--live` reads the live home page and fails unless it is the page a build made today shows, so a
 * morning build that did not ship on the day a price leaves is seen.
 *
 * **It is its own workflow (`.github/workflows/example-date.yml`), not a gate of ci.yml, on purpose.** A
 * gate there would stop every blog post and every scheduled publish the morning after the date, while the
 * live home page went on showing it: the deploy it blocked would not have changed the page. So this goes
 * red where someone looks and holds nothing back.
 *
 *   node ci/check-example-date.mjs [--due-days 3] [--today YYYY-MM-DD] [--file <home-read.json>]
 *   node ci/check-example-date.mjs --live
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { addDays, isDay, nyDate } from "../src/analysis/time.mjs";
import { datesShown, shownOn } from "../src/charts/example.mjs";

export const LIVE_PAGE = "https://twiceover.io/";

/** Today where the market is, which is also the clock the read's own day is stated in. */
export const marketDay = (now = new Date()) => nyDate(now);

const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/** What a person does about each date; a date the build handles needs nothing. */
function remedy({ what, leaves }) {
  if (leaves) return `it leaves the page by itself with the morning build of ${leaves}; nothing to edit`;
  if (what.includes("Earnings")) return "draw the Earnings card without the passed move (the Designer's drawing)";
  return "move the expiry (`spreadExpiry`, src/charts/example.mjs), or commit a newer read";
}

/**
 * @returns {{ ok: boolean, message: string }} not ok once a date the page shows has passed, when one is
 * `dueDays` away or fewer, when no projected price will be left by then, or when the file does
 * not state a date it should.
 */
export function exampleDate(read, today, dueDays = 0) {
  const cannot = (why) => ({ ok: false, message: `Cannot read the example's dates: ${why} (today ${today}).` });
  if (!isDay(today)) return cannot("today is not a date");
  if (!read?.outlook?.horizons?.length || !read.options?.cone?.length || !read.readAsOf) return cannot("the file lists no projection, range or read time");
  const dates = datesShown(read, today);
  const unread = dates.find((d) => !isDay(d.iso));
  if (unread) return cannot(`${unread.what} has no date (got ${unread.iso})`);

  const example = `The home page's ${read.ticker} example`;
  const left = (iso) => dayNumber(iso) - dayNumber(today);
  const sorted = [...dates].sort((a, b) => a.iso.localeCompare(b.iso));
  const line = (d) => `${d.what}, ${d.iso} (${remedy(d)})`;

  const passed = sorted.filter((d) => left(d.iso) < 0);
  const due = sorted.filter((d) => dueDays > 0 && left(d.iso) >= 0 && left(d.iso) <= dueDays);
  // Both in one message: a date left unfixed must not hide the next one coming.
  if (passed.length || due.length) {
    const parts = [
      passed.length ? `shows a date that has passed: ${passed.map(line).join("; ")}.` : "",
      due.length ? `is due, ${left(due[0].iso)} day(s) from ${today}: ${due.map(line).join("; ")}.` : "",
    ];
    return { ok: false, message: `${example} ${parts.filter(Boolean).join(" It also ")}` };
  }

  if (dueDays > 0) {
    const then = shownOn(read, addDays(today, dueDays)).horizons.length;
    if (then === 0) return { ok: false, message: `${example} is due: within ${dueDays} day(s) of ${today} its 3-month price leaves, and no projected price is left. Commit a newer read, or decide what stands there.` };
  }
  return { ok: true, message: `${example}: the earliest date it shows is ${sorted[0].iso}, ${left(sorted[0].iso)} day(s) from ${today}.` };
}

/**
 * The build's state is named by its share picture, which changes on the same days the page's prices do.
 * @returns {{ ok: boolean, message: string }}
 */
export function liveExample(html, shareFile) {
  const want = new URL(shareFile, LIVE_PAGE).href;
  const got = /<meta\s+property="og:image"\s+content="([^"]*)"/.exec(html)?.[1];
  return got === want
    ? { ok: true, message: `The live home page shows today's example (${shareFile}).` }
    : { ok: false, message: `The live home page is not today's: its picture is ${got ?? "missing"}, and a build today names ${want}. Run the ci workflow on main by hand.` };
}

function report({ ok, message }) {
  // `::error::` puts the sentence on the run's own summary, not only in the log.
  console.log(ok ? message : `::error::${message}`);
  if (!ok) process.exit(1);
}

async function main(argv) {
  const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  if (argv.includes("--live")) {
    const { exampleOn } = await import("../src/charts/site-fixture.mjs");
    const res = await fetch(LIVE_PAGE, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return report({ ok: false, message: `The live home page answered ${res.status}.` });
    return report(liveExample(await res.text(), exampleOn(marketDay()).shareFile));
  }
  const file = arg("--file") ?? join(dirname(fileURLToPath(import.meta.url)), "..", "src/data/home-read.json");
  const dueDays = Number(arg("--due-days") ?? 0);
  if (!Number.isInteger(dueDays) || dueDays < 0) throw new Error(`--due-days must be a whole number of days, got ${arg("--due-days")}`);
  report(exampleDate(JSON.parse(readFileSync(file, "utf8")), arg("--today") ?? marketDay(), dueDays));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));

#!/usr/bin/env node
/**
 * Red when a company's report is out and three sessions later its move is still not in the site's data
 * (stock-analyst-platform#4766, ADR 1211 Decision 6). It reads the data and SEC's public lists, not the job that adds
 * reports, so a job that never ran shows here too. It holds nothing back: .github/workflows/late-report.yml is not a
 * gate, and until a report is in, the site itself says that it is not.
 *
 *   node ci/check-late-reports.mjs
 */
import { fileURLToPath } from "node:url";
import { readData, withNext } from "../scripts/report-moves/data.mjs";
import { readFilings } from "../scripts/report-moves/sec.mjs";
import { lateReason, placeReport } from "../src/report-count/filings.mjs";

export const WHAT_TO_DO =
  "First look at the last runs of site-data.yml in stock-analyst-platform. If it could not place the report, add its row " +
  "as `pending` (the header of src/analysis/report-moves.mjs says how) from any device, and the next run fills in the move.";

export function lateReports({ reports, filings, now }) {
  return Object.entries(reports).flatMap(([t, stored]) => {
    const entry = withNext(t, stored);
    const why = lateReason(entry, filings[t] ? placeReport(entry, filings[t]).row : null, now);
    return why ? [`${t}: ${why}`] : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { reports } = readData();
  const filings = await readFilings(Object.keys(reports));
  const unread = Object.keys(filings).filter((t) => !filings[t]);
  const late = lateReports({ reports, filings, now: new Date() });
  for (const l of late) console.error(`LATE: ${l}`);
  if (late.length) console.error(`\n${WHAT_TO_DO}`);
  if (unread.length) console.error(`SEC's list could not be read for ${unread.join(", ")}.`);
  if (late.length || unread.length) process.exit(1);
  console.log(`No report is late, of ${Object.keys(reports).length} stocks.`);
}

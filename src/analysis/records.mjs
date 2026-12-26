/**
 * The records the pages are built from (stock-analyst-platform#4594). The one door to them: a page,
 * the index or a share image reads records here and nowhere else, so the release list, the per-stock off switch
 * and the projection switch each act in one place.
 *
 * A record is checked again on the way in. The trim writes it, but it is a committed file a person can edit,
 * and what it holds goes onto a public page (Security P-3). The dates and figures the drawings are built from
 * are held to their exact shape here. No clock is read: what has expired is the Worker's to take off as the
 * page is served.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ANALYSIS_LIVE, OFF, PROJECTION_ON, analysisDataDir, isPreview } from "./config.mjs";
import { CREDITS, withCredits } from "./credits.mjs";
import { isAllowedLink, isReportSource, isSecLink } from "./links.mjs";
import { STOCKS } from "./stocks.mjs";
import { isDay } from "./time.mjs";

const bad = (file, why) => {
  throw new Error(`${file}: ${why}`);
};

const instant = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v) && !Number.isNaN(Date.parse(v));
const figure = (v) => v === null || v === undefined || (typeof v === "string" && /^\$?[+−-]?[\d,]+(\.\d+)?%?$/.test(v));

export function checkRecord(file, r, stocks) {
  if (r.v !== 1) bad(file, "not a version 1 record");
  if (file !== `${r.ticker}.json` || !/^[A-Z]{1,6}$/.test(r.ticker)) bad(file, "its name is not its ticker");
  if (stocks && !stocks.some((s) => s.ticker === r.ticker)) bad(file, "its stock is not in src/analysis/stocks.mjs");
  if (!instant(r.asOf) || !instant(r.reportNoticeFrom) || !r.asOfDisplay || !r.company || !r.price?.value) bad(file, "a required field is missing");
  for (const u of [...(r.sectorRegime ?? []), ...(r.macro ?? [])]) {
    if (!isAllowedLink(u.url)) bad(file, "a narrative that links outside the allow-list");
    if (!isDay(u.date)) bad(file, "a narrative with no date");
  }
  for (const row of r.filings?.rows ?? []) if (!isSecLink(row.url) || !isDay(row.date)) bad(file, "a filing that does not link sec.gov with its date");
  if (!Array.isArray(r.credits) || !r.credits.every((c) => Object.hasOwn(CREDITS, c))) bad(file, "a credit src/analysis/credits.mjs does not hold");
  if (r.report && (!isReportSource(r.report.source) || !isDay(r.report.date))) bad(file, "its report date has no source");
  for (const [d, close] of r.chart ?? []) if (!isDay(d) || !Number.isFinite(close)) bad(file, "a price line point that is not a date and a number");
  // What is refused is named by its place. Its words are not repeated into a log.
  const figures = {
    "price fields": [r.price.value],
    technicals: [r.technicals?.rsi, r.technicals?.ma50, r.technicals?.ma200, r.technicals?.range52w?.low, r.technicals?.range52w?.high],
    peers: [r.peers?.subjectReturn3m, r.peers?.returnMedian?.median, ...(r.peers?.rows ?? []).map((x) => x.return3m)],
    moves: (r.moves?.rows ?? []).flatMap((x) => [x.low, x.high, x.median, x.endedHigher]),
  };
  for (const [place, values] of Object.entries(figures)) if (!values.every(figure)) bad(file, `its ${place} hold a figure that is not one`);
  for (const h of r.projection?.horizons ?? []) {
    if (!instant(h.expiresAt) || !isDay(h.date) || !figure(h.price) || !h.price || !h.thesis || !h.condition) bad(file, `the ${h.horizon} projection is incomplete`);
  }
  return r;
}

/**
 * A release publishes the records of the tickers in ANALYSIS_LIVE. A preview (a pull request, or a local look)
 * builds every record in the data, so a page can be read as rendered before it is released. A fixture build names
 * made-up records with ANALYSIS_DATA_DIR (deploy.sh refuses it); their stocks are not in the list.
 *
 * @returns {object[]} the records this build publishes, by ticker
 */
export function loadRecords({ env = process.env, stocks = env.ANALYSIS_DATA_DIR ? null : STOCKS, off = OFF, projectionOn = PROJECTION_ON, live = ANALYSIS_LIVE } = {}) {
  const preview = isPreview(env);
  if (!preview && !live.length) return [];
  const dir = analysisDataDir(env);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => checkRecord(f, JSON.parse(readFileSync(join(dir, f), "utf8")), stocks))
    .filter((r) => !off.includes(r.ticker) && (preview || live.includes(r.ticker)))
    .map((r) => withCredits(projectionOn ? r : { ...r, projection: undefined }));
}

/**
 * Which of a company's filings is its next results report (stock-analyst-platform#4766, ADR 1211 Decision 2). Pure:
 * no clock and no network. SEC's list is the input, and nothing in it is copied out before its form is checked.
 *
 * Results come out in an 8-K under Item 2.02, and so do Tesla's delivery counts and a bank's early warning. So a
 * filing counts only if two things hold: it came on the side of the day this stock always reports, and on the day the
 * company announced or, where it announced none, within a week of the same report last year. One of the two is a
 * filing for a person to look at. Neither is not the report.
 */
import { nextReportOf, YEAR_ON_DAYS } from "../analysis/report-dates.mjs";
import { addDays, isDay, nyDate, nyMinutes } from "../analysis/time.mjs";
import { addTradingDays } from "../book/trading-days.mjs";

export const BEFORE = "before the open";
export const AFTER = "after the close";
/** The core session in New York, in minutes. A report comes out on one side of it. */
const CORE_OPEN = 9 * 60 + 30;
const CORE_CLOSE = 16 * 60;
/** The day's closing prices take the exchange's corrections until 20:00 New York (the price job waits for it too). */
const CLOSES_FINAL = 20 * 60;

const DAY_SLACK = 7;
/** Two reports in a row are at most 111 days apart in ten years of these companies' filings. Further, and one between is missing. */
const NEXT_WITHIN_DAYS = 130;
/** Three trading days after the close that completes its move, a report that is not in the data is late. */
const LATE_AFTER_SESSIONS = 3;

const daysBetween = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** The side of the day an instant falls on, in New York, or null inside the session. */
export function sideOf(instant) {
  const minutes = nyMinutes(instant);
  return minutes < CORE_OPEN ? BEFORE : minutes >= CORE_CLOSE ? AFTER : null;
}

/** The session whose close completes a report's move. */
export const closeDayOf = ({ date, timing }) => (timing === BEFORE ? date : addTradingDays(date, 1));

export function isFinal(day, now) {
  const today = nyDate(now);
  return day < today || (day === today && nyMinutes(now) >= CLOSES_FINAL);
}

/**
 * The results filings in SEC's list of a company's filings (data.sec.gov/submissions), oldest first. An amended one
 * (8-K/A) is not a report. `acceptanceDateTime` is UTC, as its Z says.
 *
 * @returns {{ at: string, day: string, url: string }[]}
 */
export function resultsFilings(list, cik) {
  const recent = list?.filings?.recent;
  if (Number(list?.cik) !== cik || !Array.isArray(recent?.form)) throw new Error("not SEC's list for this company");
  const out = [];
  recent.form.forEach((form, i) => {
    if (form !== "8-K" || !String(recent.items?.[i]).split(",").includes("2.02")) return;
    const [at, number, document] = [recent.acceptanceDateTime?.[i], recent.accessionNumber?.[i], recent.primaryDocument?.[i]];
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(at) || !/^\d{10}-\d{2}-\d{6}$/.test(number) || !/^[\w-][\w.-]*\.html?$/.test(document)) {
      throw new Error("a results filing in SEC's list is not in the form it has");
    }
    out.push({ at, day: nyDate(at), url: `https://www.sec.gov/Archives/edgar/data/${cik}/${number.replaceAll("-", "")}/${document}` });
  });
  return out.sort((a, b) => (a.at < b.at ? -1 : 1));
}

/** A list the job can add to: the last four reports, each with its move. */
const isWhole = ({ reports, missing = 0 }) => reports.length === 4 && !missing && reports.every((r) => r.timing && !r.pending && !r.noClose);

/**
 * The next report of a stock, if one is out and can be placed.
 *
 * @param {{ next: object, reports: object[], missing?: number }} entry its reports, and its next report as stored
 * @param {{ at: string, day: string, url: string }[]} filings from resultsFilings()
 * @returns {{ row: { date: string, timing: string, url: string } | null, look: { day: string, why: string }[], other: { day: string }[] }}
 *   `look`: a filing a person should look at. `other`: one that is not the report.
 */
export function placeReport({ next: stored, ...entry }, filings) {
  const { reports } = entry;
  const next = nextReportOf(stored, reports);
  const none = { row: null, look: [], other: [] };
  // A row a person placed waits only for its move.
  if (reports[0]?.pending) return reports[0].timing ? { ...none, row: { date: reports[0].date, timing: reports[0].timing, url: reports[0].url } } : none;
  const since = filings.filter((f) => f.day > (reports[0]?.date ?? ""));
  if (!isWhole(entry)) return { ...none, look: since.map((f) => ({ day: f.day, why: "its last four reports are not all in the data" })) };

  const sides = [...new Set(reports.map((r) => r.timing))];
  const usual = sides.length === 1 ? sides[0] : null;
  const yearOn = addDays(reports[3].date, YEAR_ON_DAYS);
  const placed = [];
  const look = [];
  const other = [];
  for (const f of since) {
    const side = sideOf(f.at);
    const dayFits = next.announced ? f.day === next.date : daysBetween(f.day, yearOn) <= DAY_SLACK;
    // One filed while the market is open says nothing of the side. The company's own words do, for the day it named.
    const timing = side ?? (dayFits && next.announced ? next.timing : null);
    const sideFits = timing !== null && (side === null || side === usual);
    if (dayFits && sideFits) {
      if (daysBetween(f.day, reports[0].date) > NEXT_WITHIN_DAYS) look.push({ day: f.day, why: "a report before it is missing from the data" });
      else placed.push({ date: f.day, timing, url: f.url });
    } else if (dayFits) look.push({ day: f.day, why: side === null ? "it was filed while the market was open" : `it was filed ${side}, and this stock does not report then` });
    else if (sideFits) look.push({ day: f.day, why: next.announced ? `the company announced ${next.date}` : "it is not within a week of the same report last year" });
    else other.push({ day: f.day });
  }
  if (new Set(placed.map((p) => p.date)).size > 1) return { row: null, look: [...look, ...placed.map((p) => ({ day: p.date, why: "more than one filing fits" }))], other };
  return { row: placed[0] ?? null, look, other };
}

/**
 * Why a stock's newest report is late, or null. It reads what a trader is waiting for, not what the job did, so a job
 * that never ran is seen too.
 */
export function lateReason({ next: stored, ...entry }, row, now) {
  const today = nyDate(now);
  const next = nextReportOf(stored, entry.reports);
  const past = (close) => today >= addTradingDays(close, LATE_AFTER_SESSIONS);
  if (row) return past(closeDayOf(row)) ? `the ${row.date} report is out and its move is not in the data` : null;
  if (next.announced) return past(closeDayOf({ date: next.date, timing: next.timing ?? AFTER })) ? `the company announced a report for ${next.date}, and none is in the data` : null;
  if (entry.reports.length !== 4 || !isDay(entry.reports[3].date)) return null;
  const by = addDays(entry.reports[3].date, YEAR_ON_DAYS + DAY_SLACK);
  return past(closeDayOf({ date: by, timing: AFTER })) ? `it reported this quarter by ${by} going by last year, and no new report is in the data` : null;
}

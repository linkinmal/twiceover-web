/**
 * A stock's next and last report, once its list of reports moves on by itself (stock-analyst-platform#4766). Pure.
 *
 * A stored next date is about one report. When that report is in the list the date is spent, and nobody is there to
 * replace it: the stock then reads as "not announced", from here, until a person stores the following date.
 */
import { addDays } from "./time.mjs";

/** The same quarter a year on falls on about the same weekday: 52 weeks. */
export const YEAR_ON_DAYS = 364;
/** An unannounced report is guarded from a week before that (stocks.mjs, `cutDate`). */
const CUT_BEFORE_DAYS = 7;
/** Reports are about 90 days apart, so one this close to a stored date, or past it, is the report that date was for. */
const SAME_REPORT_DAYS = 45;

/**
 * @param {{ announced: boolean, date?: string, cutDate?: string, checkedOn?: string }} next as stored
 * @param {{ date: string, url: string }[]} reports newest first
 */
export function nextReportOf(next, reports) {
  const newest = reports[0]?.date;
  const about = next.date ?? next.cutDate;
  const spent = about ? newest > addDays(about, -SAME_REPORT_DAYS) : next.checkedOn !== undefined && newest >= next.checkedOn;
  if (!spent) return next;
  const yearAgo = reports.length === 4 ? reports[3] : null;
  // `unread`: nobody has looked for the following date, so nothing says that it was not announced.
  return { announced: false, unread: true, ...(yearAgo && { cutDate: addDays(yearAgo.date, YEAR_ON_DAYS - CUT_BEFORE_DAYS), source: yearAgo.url }) };
}

/** A stock from stocks.mjs with the dates its analysis is trimmed against. */
export const withReportDates = (stock, reports) => ({ ...stock, next: nextReportOf(stock.next, reports), last: { date: reports[0].date, source: reports[0].url } });

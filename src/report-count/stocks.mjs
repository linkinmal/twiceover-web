/**
 * The stocks a count can be asked about (stock-analyst-platform#4764): every one in
 * src/data/report-moves/reports.json, each report joined to its move in answer.json. A stock with a page of its
 * own takes its name and next report from ../analysis/stocks.mjs; every other has its name in covered.mjs and its
 * next report beside its reports. A next date whose report is in the list is spent (../analysis/report-dates.mjs).
 *
 * For a build and for the Worker. A page's script gets this as data the page printed, and does not import it:
 * the stock list carries a word such a script may not (ci/content-rules.mjs, BUNDLE_FORBIDDEN).
 */
import { nextReportOf } from "../analysis/report-dates.mjs";
import { DATES_READ, STOCKS } from "../analysis/stocks.mjs";
import committedAnswer from "../data/report-moves/answer.json" with { type: "json" };
import committedReports from "../data/report-moves/reports.json" with { type: "json" };
import { COVERED } from "./covered.mjs";

const WHEN = { "before the open": "bmo", "after the close": "amc" };
/** The name a sentence uses, where the company's full one reads badly in it. */
const SHORT = { DAL: "Delta", JPM: "JPMorgan", SOFI: "SoFi", UNH: "UnitedHealth" };

/** `unread`: the company's page was not read for this date, so nothing is claimed about an announcement. */
const nextFrom = (next, checkedOn) => (next.announced ? { announced: true, date: next.date, timing: next.timing } : { announced: false, ...(checkedOn && !next.unread && { checkedOn }) });

/** With no argument, the committed files. A test that states a move or a date passes its own. */
export function countStocks({ reports = committedReports, answer = committedAnswer, stocks = STOCKS, datesRead = DATES_READ } = {}) {
  return Object.keys(reports)
    .sort()
    .map((symbol) => {
      const entry = reports[symbol];
      const page = stocks.find((s) => s.ticker === symbol);
      const company = page?.company ?? COVERED[symbol].company;
      const next = nextReportOf(page?.next ?? entry.next, entry.reports);
      return {
        symbol,
        company,
        short: SHORT[symbol] ?? company,
        next: nextFrom(next, page ? datesRead : next.checkedOn),
        reports: entry.reports.map((r) => ({
          date: r.date,
          move: answer.rows.find((a) => a.t === symbol && a.date === r.date && a.when === WHEN[r.timing])?.pct ?? null,
          ...(r.pending && { pending: true }),
        })),
        missing: entry.missing ?? 0,
      };
    });
}

/** The stocks with a page, each with its report dates as the list of reports has them today (report-dates.mjs). */
import { withReportDates } from "../../src/analysis/report-dates.mjs";
import { STOCKS } from "../../src/analysis/stocks.mjs";
import reports from "../../src/data/report-moves/reports.json" with { type: "json" };

export const DATED_STOCKS = STOCKS.map((s) => withReportDates(s, reports[s.ticker].reports));

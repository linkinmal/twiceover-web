/** Stocks for this folder's tests, as countStocks() gave them on 24 December 2026. Never the committed data: it takes a new report as each company files one. */
import { countStocks } from "../../report-count/stocks.mjs";
import { HELD } from "../../../test-fixtures/report-count/held.mjs";

export const TODAY = "2026-12-25";
export const BAC = {
  symbol: "BAC",
  company: "Bank of America",
  short: "Bank of America",
  next: { announced: true, date: "2027-01-15", timing: "before the open" },
  reports: [["2026-10-14", -4.8], ["2026-07-14", 1.9], ["2026-04-15", 1.8], ["2026-01-14", -3.8]].map(([date, move]) => ({ date, move })),
  missing: 0,
};
export const STOCKS = [BAC, ...countStocks(HELD)];
export const stockOf = (symbol) => STOCKS.find((s) => s.symbol === symbol);

/**
 * Six stocks as src/data/report-moves/ held them on 24 December 2026, one for each way a next report can be known.
 * A test that states a real move, date or sentence reads these, because the files in src/data/report-moves/ take a
 * new report as each company files one (stock-analyst-platform#4766). Never brought up to date.
 */
const SOURCE = "https://www.sec.gov/Archives/edgar/data/1/fixture.htm";
const BEFORE = "before the open";
const AFTER = "after the close";
const rows = (timing, days) => days.map((date) => ({ date, timing, url: SOURCE }));

export const DATES_READ = "2026-12-22";

/** The three with a page, as src/analysis/stocks.mjs holds them. */
export const STOCKS = [
  { ticker: "JPM", company: "JPMorgan Chase & Co.", next: { announced: true, date: "2027-01-14", timing: BEFORE, source: SOURCE } },
  { ticker: "DAL", company: "Delta Air Lines", next: { announced: false, cutDate: "2027-01-06", source: SOURCE } },
  { ticker: "ISRG", company: "Intuitive Surgical", next: { announced: false, unread: true, cutDate: "2027-01-15", source: SOURCE } },
];

export const REPORTS = {
  JPM: { reports: rows(BEFORE, ["2026-10-13", "2026-07-14", "2026-04-14", "2026-01-13"]) },
  DAL: { reports: rows(BEFORE, ["2026-10-09", "2026-07-10", "2026-04-08", "2026-01-13"]) },
  ISRG: { reports: rows(AFTER, ["2026-10-20", "2026-07-16", "2026-04-21", "2026-01-22"]) },
  MS: { company: "Morgan Stanley", next: { announced: true, date: "2027-01-14", timing: BEFORE, source: SOURCE }, reports: rows(BEFORE, ["2026-10-14", "2026-07-15", "2026-04-15", "2026-01-15"]) },
  BLK: { company: "BlackRock", next: { announced: false, checkedOn: "2026-12-24", source: SOURCE }, reports: rows(BEFORE, ["2026-10-14", "2026-07-15", "2026-04-14", "2026-01-15"]) },
  GS: { company: "Goldman Sachs", next: { announced: false, source: SOURCE }, reports: rows(BEFORE, ["2026-10-13", "2026-07-14", "2026-04-13", "2026-01-15"]) },
};

const MOVES = {
  JPM: [-0.9, 2.5, -0.8, -4.2],
  DAL: [0, -1.8, 3.7, -2.4],
  ISRG: [-2.3, -14.1, 7.2, -0.3],
  MS: [-2.7, 0.4, 4.5, 5.8],
  BLK: [0.7, 6.6, 3, 5.9],
  GS: [-0.2, 9, -1.9, 4.6],
};

export const ANSWER = {
  ok: true,
  kind: "past-moves",
  rows: Object.entries(MOVES).flatMap(([t, moves]) => moves.map((pct, i) => ({ t, date: REPORTS[t].reports[i].date, when: REPORTS[t].reports[i].timing === BEFORE ? "bmo" : "amc", pct }))),
  rehearsal: false,
};

/** For countStocks(). */
export const HELD = { reports: REPORTS, answer: ANSWER, stocks: STOCKS, datesRead: DATES_READ };

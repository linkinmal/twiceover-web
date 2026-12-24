/**
 * The stocks with a public page, and each one's report dates (PM, stock-analyst-platform#4594: chosen from
 * public calendars and nobody's holdings; all operating companies, no funds). Edited by hand.
 *
 *   next  the report the current projections must come off for. Either the date the company itself announced,
 *         `{ announced: true, date, timing, source }`, printed on the page with that source; or, until it
 *         announces, `{ announced: false, cutDate, source }`: one week before the date it reported the same
 *         quarter last year, never printed. `source` is the company's own page or SEC filing that shows the
 *         announcement, or last year's date.
 *   last  `{ date, source }`: the last report already out. An analysis made on or before that day may
 *         predate it, so it shows no projection.
 *   cleared  captured sentences, each word for word, that trip the site's word scan for an ordinary reason
 *         ("sell-off"). Reviewed in the pull request that adds them.
 *
 * A record does not build without both dates and their sources. After a company reports, move `next` on to
 * its following report and set `last`. Moving `last` needs that report's row in
 * src/data/report-moves/reports.json in the same pull request (`pending: true` until its next close is final;
 * report-moves.mjs says the rest), or the tests stop it.
 *
 * `DATES_READ` is the day the dates below were last read at their sources: move it when you read them again. A
 * count prints it beside "had not announced" (src/report-count/), and `unread: true` keeps that claim off a stock
 * whose company page nobody has opened.
 */
export const DATES_READ = "2026-12-22";

const sec = (path) => `https://www.sec.gov/Archives/edgar/data/${path}`;

export const STOCKS = Object.freeze([
  {
    ticker: "DAL",
    company: "Delta Air Lines",
    // Not announced. Last year: 13 January.
    next: { announced: false, cutDate: "2027-01-06", source: sec("27904/000002790426000008/deltaairlinesannouncesdece.htm") },
    last: { date: "2026-10-09", source: sec("0000027904/000002790426000035/deltaairlinesannouncessept.htm") },
  },
  {
    ticker: "JPM",
    company: "JPMorgan Chase & Co.",
    next: {
      announced: true,
      date: "2027-01-14",
      timing: "before the open",
      source: "https://www.jpmorganchase.com/ir/news/2026/jpmc-to-host-fourth-quarter-and-full-year-2026-earnings-call",
    },
    last: { date: "2026-10-13", source: sec("0000019617/000162828026065582/jpm-20261013.htm") },
  },
  {
    ticker: "BAC",
    company: "Bank of America",
    next: { announced: true, date: "2027-01-15", timing: "before the open", source: "https://investor.bankofamerica.com/" },
    last: { date: "2026-10-14", source: "https://investor.bankofamerica.com/regulatory-and-other-filings/select-sec-filings/content/0000070858-26-000481/bac09302026ex991.htm" },
  },
  {
    ticker: "UAL",
    company: "United Airlines",
    // Not announced. Last year: 20 January.
    next: { announced: false, cutDate: "2027-01-13", source: sec("100517/000010051726000014/ual_12312025erex991.htm") },
    last: { date: "2026-10-20", source: sec("0000100517/000010051726000184/ual_erx09302026xex991.htm") },
  },
  {
    ticker: "NFLX",
    company: "Netflix",
    next: {
      announced: true,
      date: "2027-01-21",
      timing: "after the close",
      source: "https://ir.netflix.net/investor-news-and-events/financial-releases/press-release-details/2026/Netflix-to-Announce-Fourth-Quarter-2026-Financial-Results/default.aspx",
    },
    last: { date: "2026-10-20", source: sec("1065280/000106528026000290/nflx-20261020.htm") },
  },
  {
    ticker: "INTC",
    company: "Intel",
    // Not announced. Last year: 22 January.
    next: { announced: false, cutDate: "2027-01-15", source: sec("50863/000005086326000009/intc-20260122.htm") },
    last: { date: "2026-10-29", source: sec("0000050863/000005086326000188/intc-20261029.htm") },
  },
  {
    ticker: "ISRG",
    company: "Intuitive Surgical",
    // The company's 27 January event page was seen only through a search index, so it counts as not announced
    // until someone opens it. Last year: 22 January.
    next: { announced: false, unread: true, cutDate: "2027-01-15", source: sec("1035267/000103526726000006/q425ex-991earningsrelease.htm") },
    last: { date: "2026-10-20", source: sec("1035267/000103526726000067/q326ex-991earningsrelease.htm") },
  },
  {
    ticker: "SOFI",
    company: "SoFi Technologies",
    // Not announced. Last year: 30 January.
    next: { announced: false, cutDate: "2027-01-23", source: sec("1818874/000181887426000008/a2025q4earningsrelease.htm") },
    last: { date: "2026-10-27", source: sec("1818874/000181887426000065/a2026q3earningsrelease.htm") },
  },
  {
    ticker: "PYPL",
    company: "PayPal",
    // The event page gives the call's time and not the release's, so no timing is printed.
    next: {
      announced: true,
      date: "2027-02-02",
      timing: null,
      source: "https://investor.pypl.com/news-and-events/events/event-details/2027/PayPals-Fourth-Quarter-2026-Earnings-Call/default.aspx",
    },
    last: { date: "2026-10-27", source: sec("1633917/000163391726000086/pypl-20261027.htm") },
  },
  {
    ticker: "AMD",
    company: "AMD",
    // Not announced. Last year: 3 February.
    next: { announced: false, cutDate: "2027-01-27", source: sec("2488/000000248826000014/q42025991.htm") },
    last: { date: "2026-11-03", source: sec("0000002488/000000248826000188/q32026991.htm") },
  },
]);

export const stockFor = (ticker, stocks = STOCKS) => stocks.find((s) => s.ticker === ticker) ?? null;

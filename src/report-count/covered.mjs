/**
 * The stocks a count can be asked about, with each company's own number at the SEC, and the name of one that has no
 * page (a stock with a page is named in ../analysis/stocks.mjs).
 *
 * They are here and not beside the reports because the reports are data a job writes (stock-analyst-platform#4766).
 * What a page calls a company, and whose filings its rows may link, is decided in this repository, on a pull request.
 *
 * To cover a new stock: its four reports and their moves go into the data first, then the pull request with its line
 * here merges at once, away from the 07:07 New York build. The judge refuses either one without the other, so
 * nothing deploys in between. While the data is still committed in this repository, both go in one pull request.
 */
export const COVERED = Object.freeze({
  JPM: { cik: 19617 },
  BAC: { cik: 70858 },
  NFLX: { cik: 1065280 },
  DAL: { cik: 27904 },
  UAL: { cik: 100517 },
  INTC: { cik: 50863 },
  ISRG: { cik: 1035267 },
  SOFI: { cik: 1818874 },
  PYPL: { cik: 1633917 },
  AMD: { cik: 2488 },
  WFC: { cik: 72971, company: "Wells Fargo" },
  C: { cik: 831001, company: "Citigroup" },
  GS: { cik: 886982, company: "Goldman Sachs" },
  MS: { cik: 895421, company: "Morgan Stanley" },
  BLK: { cik: 2012383, company: "BlackRock" },
  UNH: { cik: 731766, company: "UnitedHealth Group" },
  JNJ: { cik: 200406, company: "Johnson & Johnson" },
  TSLA: { cik: 1318605, company: "Tesla" },
  MSFT: { cik: 789019, company: "Microsoft" },
  META: { cik: 1326801, company: "Meta" },
  AAPL: { cik: 320193, company: "Apple" },
  AMZN: { cik: 1018724, company: "Amazon" },
  GOOGL: { cik: 1652044, company: "Alphabet" },
  IBM: { cik: 51143, company: "IBM" },
  NOW: { cik: 1373715, company: "ServiceNow" },
  BA: { cik: 12927, company: "Boeing" },
  CAT: { cik: 18230, company: "Caterpillar" },
  GE: { cik: 40545, company: "GE Aerospace" },
  V: { cik: 1403161, company: "Visa" },
  AXP: { cik: 4962, company: "American Express" },
  PLTR: { cik: 1321655, company: "Palantir" },
});

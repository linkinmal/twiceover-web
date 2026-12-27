/**
 * "How our analysis works", page 1's thirteen entries (stock-analyst-platform#3829; ADR 0990/0993;
 * copy is Growth's, `ai-team/growth/site-copy-explainer-pages.md`, verbatim as the build reference
 * `explainer-pages-3818-2026-09-24.html` sets it). Keyed by the one section list's keys: each entry's
 * name and plan come from `sections.mjs`, never from here, so page 1 cannot disagree with the band or
 * /pricing (ADR 0990's one-list rule; `explainer-sections.test.mjs` enforces the keys).
 *
 * The Outlook has one paragraph (`about`); every other section has "Shows" and "Feeds the Outlook".
 */
import { SECTIONS } from "./sections.mjs";

export const EXPLAINER_ENTRIES = {
  "outlook": {
    about: "Where our analysis projects the price about three months out, with its date and the reason behind it. Our AI judges the evidence and our code works out the price.",
  },
  "fundamentals": {
    shows: "Market cap, P/E and earnings per share. Earnings come from the company's SEC filings and carry their fiscal year.",
    feeds: "What we make of the stock's valuation. That also takes in how revenue, margins and earnings per share are trending, and where P/E sits against the stock's own past range.",
  },
  "earnings": {
    shows: "The next report's date and time, marked confirmed or projected, with the consensus estimates for earnings per share and revenue. The last report against its estimates, labelled GAAP or adjusted. The move options price in for the next report, and the next ex-dividend date and amount.",
    feeds: "What we make of results once they are out. On Premium, we also judge the next report, and one due before the date gets its own share of the projected move. A dividend that goes ex before the date comes off the price.",
  },
  "earnings-history": {
    shows: "The last eight reports. Each report shows its beat or miss, and how the stock actually moved against what options implied beforehand.",
    feeds: "The beats and misses, and how far the stock moved on past reports. Those moves set how much of the projected move a coming report can account for.",
  },
  "insiders": {
    shows: "Open-market buying and selling by the company's officers and directors over the last six months, from their SEC Form 4 filings.",
    feeds: "Insiders' net buying or selling over those six months, read together with options and short interest.",
  },
  "technicals": {
    shows: "The 50- and 200-day moving averages, RSI and the 52-week range, with today's price marked. Also how the stock has moved over the past five years, or its full history if shorter, across rolling 10-, 63- and 126-trading-day windows: the share that ended higher, the median move and the middle half of outcomes.",
    feeds: "The stock's trend: how it did against the market over the past six months, leaving out the last month. The averages, RSI and range are there for you to read. They do not move the projected price.",
  },
  "options": {
    shows: "Put/call ratios for volume and open interest, implied volatility across expiries, skew and open interest by strike. Short interest as a share of shares outstanding, as of its settlement date, with days to cover.",
    feeds: "The size of the projected move. Where quotes allow, it is scaled to the move options imply. Skew, put/call ratios, open interest and short interest show how traders are positioned.",
  },
  "flow": {
    shows: "The largest options trades of the last five sessions. Each trade shows whether it was a call or a put, with its time, strike, expiry, size, premium and where it printed against the bid and ask.",
    feeds: "Where the large money went, read together with options, short interest and insiders.",
  },
  "sector": {
    shows: "A short written summary of what is driving the stock's sector now. It covers things like demand, costs, policy, rotation and the sector's own earnings.",
    feeds: "Whether we expect the stock's industry to do better or worse than the market.",
  },
  "peers": {
    shows: "The stock's closest peers, with P/E and 3-month return side by side. Also how closely the stock has moved with its sector fund and with the S&P 500 over the last 252 trading days, as beta and correlation of daily returns. Against the S&P 500 alone when the stock has no sector fund.",
    feeds: "Whether the stock looks cheap or expensive beside its peers. The more closely it moves with its industry and the market, the more our view of those counts.",
  },
  "news": {
    shows: "Recent SEC filings and the material news from major financial newsrooms: earnings, guidance, deals, share offerings, trial outcomes and leadership changes. Each item carries its source, its time and a one-line summary. The next monthly options expiry sits below.",
    feeds: "What is new about the company, and how much of it the price may already reflect: the recent SEC filings and, on Core and Premium, the headlines.",
  },
  "voices": {
    shows: "What prominent traders on X are saying about the stock right now. Each post is linked, dated and summed up in one line.",
    feeds: "Posts about the stock are read with its news. Posts about its industry or the market count toward our view of the industry or the market.",
  },
  "macro": {
    shows: "The macro board: every reading as one graph of a year ago, three months ago, a month ago and now, inside the year's range. The VIX and the S&P 500 lead. Treasury yields, inflation, jobs, recession gauges, the dollar, oil, gold and copper follow. The economic releases reported and the calendar ahead sit below.",
    feeds: "What we make of the market, oil, the dollar and interest rates. The more closely the stock has moved with one of them, the more it counts.",
  },
};

/** Page 1's order: the section list's own, which already leads with the Outlook. */
export const EXPLAINER_ORDER = SECTIONS.map((s) => s.key);

/** The entry's anchor, from the section's own name: "Earnings & dividends" → "s-earnings-and-dividends". */
export const entryAnchor = (name) => `s-${name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

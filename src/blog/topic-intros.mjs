/**
 * topic-intros — the paragraphs a topic page carries about its subject. Growth's, from
 * `ai-team/growth/blog-site-copy.md` section 5b. Each topic is two paragraphs: the first says what the subject
 * is, in the words a trader searches; the second says what the posts do with it. No figure here goes stale and
 * no post is linked. A topic with no post yet still has an intro, so the first post in it needs no code change;
 * its second paragraph promises only how a post there will be built.
 */
export const TOPIC_INTROS = Object.freeze({
  "option-math": [
    "An option's price has parts. One part is the gap between the stock price and the strike price. Another is the time left until expiration. A third is implied volatility, which is the size of move the options market expects.",
    "Traders call the sharp drop in implied volatility after an earnings report IV crush. It can leave a call option worth less even when the stock rises. Posts here work the option math through an example, one step at a time, so you can see what moved the premium.",
  ],
  "expiration-assignment": [
    "Every option has an expiration date. An option that finishes in the money by a cent or more is normally exercised automatically. A call is in the money when the stock is above the strike price. A put is in the money when the stock is below it.",
    "Assignment is the other side of exercise: the option writer has to deliver on the contract. Posts here cover early assignment on a covered call before the ex-dividend date, and what can happen to an expiring option in the hours after the closing bell.",
  ],
  "earnings": [
    "A company reports earnings every quarter. Before the report, options prices carry an estimate of how far the stock will move afterward. Traders call it the implied move, or the expected move. The company may also give guidance, its own forecast for the months ahead.",
    "Posts here set the implied move beside what stocks actually did. They look at which companies report earnings this week and how far each stock moved after past reports. They also check what new guidance changes, because a higher sales forecast can leave the profit forecast where it was.",
  ],
  "company-events": [
    "In a merger, one company agrees to acquire another. In a tender offer, the bidder asks shareholders to hand over their shares at a stated price. In a spin-off, a company gives its shareholders stock in a new company.",
    "After a deal is announced, the target's stock often trades below the value of the offer. Traders call that gap the merger spread. It reflects the wait until closing and the risk that the deal fails. Posts here read the deal filings and work out what the spread says, for cash offers and for all-stock offers.",
  ],
  "reading-the-document": [
    "Public companies file documents with the SEC, and anyone can read them free on EDGAR. An 8-K reports a major event. A 10-Q is the quarterly report and a 10-K is the annual one. A prospectus sets out the terms of something offered to investors.",
    "These documents hold facts a headline leaves out. Posts here read them closely: a late filing notice, an earnings release, free cash flow in a company's results, the fine print of a volatility note. They quote the lines that matter and explain them in plain words.",
  ],
  "market-plumbing": [
    "Stock prices can move for mechanical reasons. An index fund holds the stocks in its index, so it has to trade when the index changes its members. On some days the market closes early and volume shrinks. In a crash, a few very large sellers can matter a great deal.",
    "Posts here show how these mechanics work, with market data and official reports: the Russell rebalance, the half day after Thanksgiving, and who did the selling on Black Monday in 1987.",
  ],
  "macro-fed": [
    "Some news moves most stocks at once. The Federal Reserve's rate committee meets eight times a year and sets a target for short-term interest rates. Inflation reports such as the Consumer Price Index (CPI) come out on a published schedule. Each one can change what traders expect for rates.",
    "Posts here compare what the market expects with what the Fed has said. They check how close the Fed's dot plot has come in past years, set bond yields against the Fed's forecast, and work out when the next yearly inflation rate is due.",
  ],
  "policy-geopolitics": [
    "Tariffs, wars and speeches can change what companies earn and what investors will pay for those earnings. The link between a headline and a stock price is rarely a straight line. Some effects show within days. Others take quarters to reach a company's results.",
    "A post here takes one event and follows it into the numbers, from what was said or decided to what companies reported and how their stocks moved.",
  ],
  "other-markets": [
    "Stocks do not move alone. Oil, gold, government bonds, the dollar and bitcoin each pull on stock prices in their own way. Higher bond yields, for example, can lower what investors will pay for future profits.",
    "Posts here explain how one of these markets works and what moves its price, such as why a US crude oil futures contract settled below zero in April 2020.",
  ],
  "sectors-industry": [
    "A sector is a group of companies in the same line of business, such as banks, energy producers or chip makers. Each has numbers of its own that move its stocks. Oil traders, for example, watch the weekly petroleum report from the Energy Information Administration (EIA).",
    "Posts here take one of those industry numbers and explain what it measures, how it is put together and how much weight it can carry.",
  ],
  "risk-sizing-behaviour": [
    "Position sizing is how much of an account goes into one trade. It matters because losses and gains are not symmetric. A fall of 50 percent needs a rise of 100 percent to get back to even.",
    "The Kelly rule, also called the Kelly criterion, turns the odds of a bet into a size. Posts here work through the math with a coin flip anyone can follow, and show why betting too much can lose money even when the odds are in your favor.",
  ],
  "levels-patterns": [
    "Traders draw lines on charts. Support is a price where a stock has stopped falling before. Resistance is a price where it has stopped rising. A gap is a jump between one day's close and the next day's open, and a gap fill is a return to the old price.",
    "A post here takes one of these ideas and tests it against price history. It states the rule, the period and how many cases it found.",
  ],
  "positioning-flow": [
    "Who holds a stock, and who is betting against it, is public in pieces. Short interest is the number of shares sold short and not yet bought back. A 13F is a quarterly filing in which large investment managers list what they hold.",
    "A 13F can mislead a quick reader. It lists an option at the value of the shares behind it, which can be many times what the option cost. Posts here read the filings line by line, so you know what a headline figure is counting.",
  ],
  "number-in-the-headline": [
    "A news story often rests on one number, such as a percentage, a record or a total. Headline numbers are easy to repeat and hard to check. The starting point, the period and the way it was counted can change what the number means.",
    "A post here takes one number from the news, works it out again from the original data and shows each step.",
  ],
  "how-to-read": [
    "Traders watch a few charts closely. The yield curve plots what the government pays to borrow for short and long periods. A payoff diagram shows what an options position is worth at expiration for each stock price. The VIX turns option prices into an estimate of how much the S&P 500 may swing over the next 30 days.",
    "Posts here show how to read a chart like these, what it has signaled before and when the signal has failed.",
  ],
});

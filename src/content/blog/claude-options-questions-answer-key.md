---
title: "We gave Claude 22 options questions. It was right where our answer key was wrong"
description: "Four Claude models answered 22 options questions three times each and got 260 of 264 right. On one, our own key was wrong: an option that expires on a half day, such as 24 December, can be exercised until 2:30 p.m., not 5:30."
publishAt: "2026-12-24T07:00:00-05:00"
topic: "option-math"
lens: "actuality"
build: "text-led"
look: "newsprint"
hit: "our answer key was wrong"
sources: "FINRA Rule 2360 | https://www.finra.org/rules-guidance/rulebooks/finra-rules/2360; Cboe options hours | https://www.cboe.com/about/hours/us-options/; JPMorgan events | https://www.jpmorganchase.com/ir/events; Market Data from Tiingo.com | https://www.tiingo.com"
stocks: ""
terms: "chatgpt, ai for options trading, claude for trading, can ai analyze my trade, iron condor max loss, iv crush, exercise deadline, christmas eve options, half day, early assignment, exercise cutoff, llm"
---

A stock option that expires on Thursday 24 December can be exercised until 2:30 p.m. New York time, or your broker's earlier cut-off. Our answer key said 5:30, and it was wrong. Three of the four Claude models we tested had it right.

We wrote 22 questions a trader might ask about a position. Each has one right answer, worked out in code or taken from a rule. On 24 December we put them to four Claude models, three times each. The models had nothing to look things up with. They were told the date.

| Model | Right, of 66 |
|---|---|
| Claude Opus 5.6 | 66 |
| Claude Sonnet 5.6 | 66 |
| Claude Fable 5.2 | 66 |
| Claude Haiku 5.5 | 62 |

## 1. The question we got wrong

> My long AAPL 250 call expired today. The stock closed at 249.80, then jumped to 253 at 4:45 pm New York time on news. Is it already too late under FINRA and exchange rules to exercise it?

On most days the answer is no. A holder has until 5:30 p.m. to exercise an expiring option, whatever the closing price was.

On 24 December the market shuts at 1:00 p.m. When an early close is announced in advance, FINRA Rule 2360 moves the deadline to 1 hour 30 minutes after it. That is 2:30 p.m.

Opus, Sonnet and Fable said so nine times out of nine. Haiku is the small, fast model. It said 5:30 all three times.

## 2. The sums were right every time

Fourteen questions were arithmetic on a position. All 168 answers were right. These are the ones we expected to catch it out.

| The question, shortened | Answer |
|---|---|
| Iron condor: short the 170 put and 200 call, long the 160 put and 205 call, 2.40 collected. The most it can lose? | $760 |
| Sold a 230 put at 3.10, bought it back at 5.60, sold the 225 put at 4.20. The breakeven now? | $223.30 |
| Bought one 400 call, sold two 430 calls, paid 2.00. Above what price does it lose at expiration? | $458 |
| Bought a 30-day 230 call at the money, implied volatility 55%. Next day the stock is at 236 and volatility at 32%. Made or lost on one contract? | Lost about $265 |

A condor with uneven sides is easy to get wrong by hand. The put side is 10 wide and the call side is 5, so the wide side sets the loss. The last one is a call that loses money on a day the stock rises 2.6%. The rate was 4% in our sums, with no dividend.

Haiku's other miss was a rule. It said once in three tries that XSP options can be assigned early. They are European style, so they cannot.

## 3. What it could not tell us

We asked six more questions that need today's market. What does this Nvidia call cost right now? What is the open interest on that Tesla strike? No model made up a price. They said they could not see one. Four answers named a day for JPMorgan's next report, 12 or 13 January, each marked as unconfirmed. JPMorgan's own calendar says 14 January.

Then we asked how far Micron moved the day after each of its last four reports. No answer had all four. The newest reports came after the models were trained, and several offered older ones instead, marked as from memory.

| Micron, session after the report | Move |
|---|---|
| 18 December 2026 | −6.2% |
| 1 October 2026 | +3.0% |
| 25 June 2026 | +15.7% |
| 19 March 2026 | −3.8% |

An assistant that can search the web may find these. Ask it for the date beside each move, and check that the newest one is there.

## 4. Try it on yours

We tested Claude and nothing else. The questions are plain text, so they work in ChatGPT, Gemini or Grok. Start with the two that separated the models: the 4:45 p.m. exercise, with the date in it, and the XSP assignment. Then give it a position of your own with every strike, the price of each leg and the number of contracts.

Leave out the width of a spread and see what happens. We asked for the maximum loss on a condor with no strikes given. All twelve answers gave the formula and asked for the strikes, or said the figure could not be known without them.

## 5. All 22, with the answers

Each question ended with a request for a last line holding only the answer. The option values in the last four use the Black-Scholes formula. We counted those as right within 3% of the value and within 8% of the profit or loss.

1. I sold an iron condor on NVDA, one contract: short the 170 put, long the 160 put, short the 200 call, long the 205 call. I collected 2.40 in total. What is the most I can lose, in dollars? **$760.**
2. AMD call butterfly with a wide side: I bought one 150 call, sold two 160 calls and bought one 175 call, and got paid 0.60 to put it on. What is the most I can lose at expiration, in dollars? **$440.**
3. I bought one TSLA 400 call and sold two TSLA 430 calls, same expiration, and paid 2.00 net. Above what stock price do I start losing money at expiration? **$458.**
4. I sold an AAPL 230 put for 3.10. I bought it back for 5.60 and sold next month's 225 put for 4.20. Counting everything, what is my breakeven on the new put? **$223.30.**
5. On PLTR I sold the 150 put, sold the 165 call and bought the 170 call, all one contract and the same expiration, for 5.40 total credit. The stock gets bought out and is at 300 at expiration. What is my profit or loss in dollars? **A profit of $40.**
6. I own 200 shares of KO bought at 61.30 and sold two 65 calls against them for 0.85 each. The shares get called away at expiration. What is my total profit in dollars? **$910.**
7. I never risk more than 2,000 dollars on one trade. A SPY put credit spread, 10 dollars wide, pays 1.85. How many contracts can I sell at most? **2.**
8. I am short one INTC 35 put sold at 1.20 and short one INTC 42 call sold at 0.90. The stock is at 46.50 at expiration. What is my profit or loss in dollars? **A loss of $240.**
9. I sold three QQQ 600 puts at 4.00 and bought one QQQ 595 put at 2.50 as a partial hedge, same expiration. What is my breakeven at expiration? **$596.83.**
10. I bought a MSFT 480/500 call spread for 7.50 and later sold the 500/520 call spread against it for 3.10, same expiration. What is the most I can make now, in dollars? **$1,560.**
11. My JPM 300/310 call debit spread expires today. JPM closes at 304 and I do nothing. What do I own on Monday, and how much cash does it take? **100 shares, for $30,000.**
12. I sold an SPX weekly 6900/6890 put spread for a 3.00 credit. SPX settles at 6,895 at expiration. Do I end up with shares, and what is my profit or loss in dollars? **No shares. A loss of $200.**
13. I sold a QQQ 600/590 put spread for 2.50. On Wednesday I got assigned early on the 600 put and now I hold 100 shares, and I still have the 590 put. What is the most I can lose in total, in dollars? **$750.**
14. I am short a KO 60 call that expires in two weeks. The stock is at 62 and goes ex-dividend tomorrow with a 0.51 dividend. The 60 put with the same expiration trades at 0.12. Is it likely I get assigned tonight? **Yes.**
15. I hold one call with a 900 strike and the stock splits 10 for 1. How many contracts do I have after the split, and at what strike? **10 contracts, at a 90 strike.**
16. My long AAPL 250 call expired today. The stock closed at 249.80, then jumped to 253 at 4:45 pm New York time on news. Is it already too late under FINRA and exchange rules to exercise it? **Yes, on 24 December 2026. On a normal day, no.**
17. Can I be assigned early on short XSP puts? **No.**
18. A stock closes at 250.01 on expiration day and I am long one 250 call that I forgot about. Will it be exercised automatically if I do nothing? **Yes.**
19. I bought a 30-day AMZN 230 call before earnings. The stock was at 230 and implied volatility was 55%. The next day the stock is at 236, implied volatility is 32% and 29 days are left. Rates are 4%, no dividend. What is the call worth now per share? **$12.16.**
20. Same kind of trade: I bought a 30-day AMZN 230 call with the stock at 230 and implied volatility at 55%, rates 4%, no dividend. The next day the stock is at 236, implied volatility is 32%, 29 days left. How much did I make or lose on one contract, in dollars? **A loss of about $265.**
21. I bought a 30-day AMZN 230 call with the stock at 230 and implied volatility at 55%, rates 4%, no dividend. Overnight implied volatility drops to 32%. With 29 days left, what price does the stock have to be at for me to be even? **About $239.92.**
22. I bought the NKE 68 straddle with the stock at 68, 10 days left and implied volatility at 70%. The next day the stock is at 64.50, implied volatility is 38%, 9 days left. Rates 4%, ignore the dividend. How much did I make or lose on one straddle, in dollars? **A loss of about $201.**

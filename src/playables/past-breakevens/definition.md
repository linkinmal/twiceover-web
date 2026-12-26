# Has it moved past your breakevens after earnings? — the definition

The page's math and words, with no code. The count, its sentences and its notes are made by one shared module outside this folder, `src/report-count/count.mjs` (stock-analyst-platform#4764, the PM's ruling of 24 December 2026, checked by QA). This page adds the form, the messages, the drawing and the opening example. The separate checker works from this file alone (blog-playables-routine.md section 2 step 6).

## What it teaches

A past move means something only next to your own trade. The same four moves can all stay inside one trade's breakevens and all go past another's.

## What the page is given

One entry for each stock: its symbol, its company name, a short name for sentences, its last reports (newest first; each a date and a move in percent to one decimal, or no move when none could be sourced), and what is known of its next report: an announced date with "before the open", "after the close" or no time, or "not announced" with the day that was checked (or with no such day). A move is the first close after the report against the last close before it. **Today** is the calendar date in New York.

## The form

| Box | Shown for | Accepted |
|---|---|---|
| Stock | always | one of the stocks given |
| Your trade | always | one of the eight kinds below |
| Stock price now | always | a price |
| Expires | always | a calendar date, today or later |
| First strike | always | a price |
| Second strike | iron condor only | a price, not below the first strike |
| Price per share | always | a price below the stock price |

**A price** is from $0.01 to $1,000,000, judged as typed. It is read by the reader every tool page shares (`_kit/number-input.mjs`): digits with at most one decimal mark, a dot or a comma ("104,5" is 104.5), or with thousands separators ("1,250" is 1250); spaces at either end are ignored.

**Money prints** with a dollar sign, two decimals and a comma between thousands: "$50.00", "$1,250.00". A strike in the trade line prints without either sign or comma ("1100").

| Kind | First strike's label | Price label | Breakeven | Past it on the way up | Past it on the way down |
|---|---|---|---|---|---|
| Long call | Strike | You paid, per share | strike + price | makes money | loses |
| Long put | Strike | You paid, per share | strike − price | loses | makes money |
| Call debit spread | Strike you bought | You paid, per share | strike + price | makes money | loses |
| Call credit spread | Strike you sold | You collected, per share | strike + price | loses | makes money |
| Put debit spread | Strike you bought | You paid, per share | strike − price | loses | makes money |
| Put credit spread | Strike you sold | You collected, per share | strike − price | makes money | loses |
| Long straddle | Strike | You paid, per share | strike − price, and strike + price | makes money | makes money |
| Iron condor | Put you sold; second: Call you sold | You collected, per share | put strike − price, and call strike + price | loses | loses |

The line under the boxes. For the four spreads: "The other strike does not move the breakeven." For the iron condor: "The two strikes you bought do not move the breakevens." For the others there is none.

## The count

1. Breakevens are rounded to the cent, a half up. So is the stock price.
2. **Landing price** of a report = the stock price as typed × (1 + the move / 100), rounded to the cent, a half up.
3. **One breakeven.** Above the stock price, a report counts when its landing price is strictly above it ("rose"). Below the stock price, when it is strictly below it ("fell"). A move the other way never counts.
4. **Two breakevens.** A report counts when its landing price is strictly above the upper one (up) or strictly below the lower one (down). A report counts once.
5. Landing exactly on a breakeven does not count. A report with no move does not count and leaves the total.

The count is made only when all of this holds, checked in this order; otherwise the page prints the sentence given and counts nothing:

- **Too early:** the options expire before the move after the announced next report. They reach it when they expire on the report's day or later for a report before the open, and on a later day for one after the close or with no time given. Otherwise: "Your options expire on `8 January`, before the move after `JPM`'s `14 January` report. There is nothing to count." An announced date whose report is already among the last reports is spent and is not used.
- **On a breakeven:** the stock price equals a breakeven: "At `$288.50`, `JPM` is exactly on your breakeven. There is nothing to count."
- **Outside:** with two breakevens, the stock price is above the upper or below the lower: "At `$320.00`, `JPM` is already above both of your breakevens. There is nothing to count." ("below" the other way.)
- **No moves:** none of the reports has a move: "We cannot measure any of `JPM`'s last reports yet. There is nothing to count."

## The result sentences

`N` reports in all, `M` of them with a move, `C` counted, `U` up, `D` down. "`of`" is "its last `N` reports" when every report has a move, and "the `M` reports we can measure" when one has none ("the 1 report we can measure").

- One breakeven, `C` ≥ 1: "After `C` of `of`, `JPM` rose further than your breakeven is from today's price." ("fell" when the breakeven is below.)
- One breakeven, `C` = 0: "After none of `of` did `JPM` rise further than your breakeven is from today's price." ("fall".)
- Two, `C` ≥ 1: "After `C` of `of`, `JPM` moved further than one of your breakevens is from today's price: `U` up, `D` down."
- Two, `C` = 0: "After none of `of` did `JPM` move further than either of your breakevens is from today's price."
- Then, with one: "Above it, this trade `makes money` at expiration." or "Below it, …"; with two: "Past either one, this trade `loses` at expiration." The words come from the kinds table, on the side the breakeven is on.
- Under every count: "Each past move is laid on today's price. Options were priced differently before those reports, so this does not say how this trade would have done then. Breakevens apply at expiration."
- A stock just picked, before its trade is typed: "How `SOFI` moved after its last `4` reports. Type `SOFI`'s price and your trade to see your breakevens over them."

Notes about the report date come from the shared module as they are, under the sentence, whether there is a count or not:

- **A report is not in the count yet**: its announced date is today or past and its move is not in, or it is listed and its move is still waited for. "The `14 January` report is not in this count yet." Then, on that report's own day, "If it is already out, check that your options expire after the next one.", whatever time the company gave; and on a later day, "Check that your options expire after the next one." The second sentence is left out when the company has announced the date of the report after it, because *Too early* checks that date.
- **No date is announced**, one of: "`Delta` may have reported again since `9 October`. Check that your options expire after its next report.", from 358 days after the oldest of its four reports; "On `22 December`, `Delta` had not announced its next report date. Check that your options expire after that report.", for 14 days after the day that was checked; otherwise "Check that your options expire after its next report."
- **The next report is announced and still ahead:** none.

## The trade line

Above the sentence: "`JPM` at `$300.00`: `trade`, expires `15 Jan`." The date takes its year when it is more than 330 days after today. A strike prints bare when whole ("305") and with two decimals otherwise ("52.50"). The trade reads:

- "`305` call, paid `$2.00`"; "`95` put, paid `$1.10`"; "`300` straddle, paid `$9.00`";
- "call debit spread, bought the `300`, paid `$4.00`"; "put debit spread, bought the `300`, paid `$4.00`";
- "call credit spread, sold the `310`, collected `$1.00`"; "put credit spread, sold the `290`, collected `$1.00`";
- "iron condor, sold `290` put, `310` call, collected `$1.50`".

With no trade yet it is the company and its symbol: "SoFi Technologies (SOFI)."

The opening example has "Made-up example." in front. Its price is ours and not the stock's. Once the reader changes another box first, the mark is "Made-up price.", in front of the trade line and of the answer beside the boxes, and the first line under the boxes says "$50.00 is a price we made up. Type BAC's current price." Typing in the price box, or picking a stock or a trade, ends both. A picture that stays keeps its mark.

## Bad and unfinished input

Every box is judged on its own, as far as the boxes it is compared with are filled and good. While a box is empty or bad the page shows the last picture that typing stopped on: 45, on the way to 450, is not one. A message appears under a bad box half a second after typing stops, and goes as soon as the box is good. An empty box has no message. A date the browser has not finished (none, or a year before 2000) is an empty box.

| Case | Message, under its own box |
|---|---|
| Not a number, or under $0.01 | "Type a price above 0." |
| A comma with three digits that could be read two ways | "Type it without a comma, like 1250." |
| Over $1,000,000 | "Type a price up to 1,000,000." |
| Condor, call strike below the put strike | "The call strike is below the put strike." (under the call strike) |
| The date is before today | "This date has passed." |
| Price per share at or above the stock price | "Type the price for one share, like 1.50." |
| Price per share (below the stock's) that leaves a breakeven at or below $0 | "This leaves no breakeven. Check the price." |

**Is that per share?** The page adds under that box "Is that per share? A price of 1.50 is typed 1.50, not 150." when the price per share is more than:

- for the four spreads and the condor, a tenth of the stock price;
- for a long call and a long put, a quarter of the stock price, after taking off what the option is already in the money by (stock price − strike for a call, strike − stock price for a put, and nothing when that is below zero).

Exactly a tenth or a quarter is not asked. A straddle is never asked. It hides nothing: the count stays. A typed price of $0.004, which rounds to nothing, is under $0.01 and refused.

**Picking another stock** empties the price, the date, the strikes and the price per share, and shows its moves alone. **Picking another trade** empties the strikes and the price per share, keeps the date and the stock price the reader typed (while the price is still ours it is emptied too, and so is the date unless the reader set it), and shows the moves alone until the new trade is complete. A reload returns the opening example.

## The picture

- One column a report, **oldest on the left**, on a percent scale with the stock price as zero.
- A counted report is a wide solid bar that crosses its breakeven line and shows at least 4 units beyond it. Any other is a narrow hollow bar. **The number of solid bars is the count.**
- The ground between the breakevens is shaded; with one breakeven, from it to the far edge. No count, no shade and no solid bar.
- Beside each breakeven line: its price, and its distance from the stock price in percent to two decimals, signed ("+3.83%", "−3.83%", with a minus sign U+2212). Both prices are rounded to the cent first; an exact half rounds away from zero; a distance that rounds to nothing prints "0.00%" with no sign. Beside zero: the stock price and "today"; before a trade is typed, "0%".
- A breakeven more than twice as far as the longest move is off the chart, and exactly twice as far is on it. When every move is smaller than 1%, the longest counts as 1%, so the limit is 2%. Off the chart means: no line, an arrow (↑ or ↓) before its distance, and the shade runs to within 2 units of the edge.
- A move prints signed to one decimal; no change is "0.0%". A report with no move prints "not shown".
- A hollow bar's move is printed at the end of its bar. Where one would touch a breakeven line, all of them on that side of the stock price move across the zero line; where they would touch the other breakeven there, they sit just past the breakeven on their own side.
- The picture's text for a screen reader names every report, its move, and whether it is past.

## The opening example

Bank of America, an iron condor: stock price $50.00, put sold 49, call sold 51, collected $0.50 a share; breakevens $48.50 and $51.50. It is marked "Made-up example." Its moves are the real ones. Its expiration is the first monthly expiration after the day the page is built (the third Friday, or the day before it when the exchange is closed that Friday) that reaches the next announced report. Built on 25 December 2026: 15 January 2027.

With the moves of 24 December 2026 (−4.8%, +1.9%, +1.8%, −3.8%, newest first) the landing prices are $47.60, $50.95, $50.90 and $48.10: two past, both down. "After 2 of its last 4 reports, BAC moved further than one of your breakevens is from today's price: 0 up, 2 down. Past either one, this trade loses at expiration."

## The answer beside the boxes

At phone width the figure is above the boxes, so half a second after typing stops the result sentences and the notes print under the boxes as well, and only while every box is filled and good. On a wider screen that line is there for a screen reader only.

## The stamp

"As of" is the day the page was built, which is the day its moves were read into it; the site is built every day. The credit "Market Data from Tiingo.com" is a link.

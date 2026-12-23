# Wheel strategy calculator — the definition

The page's math in words, with no code. The module (`wheel.mjs`) and the page's words (`wheel-view.mjs`) follow this file; the separate checker works from this file alone (blog-playables-routine.md §2 step 6). The wording rule is the PM's of 2026-12-15 (blog-playables.md §2 row 7).

## What it teaches

The wheel has two results, not one. The premium comes in a little at a time, every cycle. The stock result comes once, when the shares are bought on assignment and later sold or still held, and it can be larger than all the premium together. The page always prints the two side by side, and the net under them.

## The model

Everything is for **one contract, 100 shares**. Every option is on the same stock.

- **Puts.** `Np` puts are sold one after another, each with the same strike `Kp` and the same premium `Pp` a share.
- **Three paths.** The reader picks one:
  1. **Never assigned.** All `Np` puts expire. No shares are ever held. No call is sold.
  2. **Called away.** The last of the `Np` puts is assigned: 100 shares are paid for at `Kp`. Then `Nc` calls are sold one after another, each with strike `Kc` and premium `Pc` a share. The last call is exercised: the 100 shares go at `Kc`.
  3. **Still holding.** As path 2, except that every one of the `Nc` calls expires. The 100 shares are still held, and are valued at the stock price `S` the reader types.
- No other cash moves: no commissions, no interest on the cash, no dividends, no early assignment, no taxes.

## The inputs

| Input | Used on paths | Range accepted | Read as |
|---|---|---|---|
| Put strike `Kp` | all | above $0.00, up to $100,000 | dollars a share |
| Put premium `Pp` | all | above $0.00 and **below** `Kp` | dollars a share |
| Puts sold `Np` | all | a whole number from 1 to 52 | count |
| Call strike `Kc` | 2, 3 | above $0.00, up to $100,000 | dollars a share |
| Call premium `Pc` | 2, 3 | above $0.00, up to $100,000 | dollars a share |
| Calls sold `Nc` | 2, 3 | a whole number from 1 to 52 | count |
| Stock price at the end `S` | 3 | $0.00 up to $100,000 (zero is accepted) | dollars a share |

A typed number is digits with at most one decimal mark, a dot or a comma; spaces at either end are ignored. A comma followed by exactly three digits is a thousands separator and is refused (so `1,000` is refused and `1000` is accepted). A sign, an exponent, a space inside, a typed `$`, or other text is refused. (This is the shared reader the other tool pages use.) Settled cases: a bare mark is a number (`.5` is 0.5, `5.` is 5, `,5` is 0.5); two marks (`1,250.5`, `1.2,3`), an empty box and a box of spaces are refused with the box's own message; the comma message is used only when the text, outer spaces trimmed, ends in a comma and exactly three digits (`1,250`, `0,500`, a premium typed `1,005`), and then in place of the box's own message, on any box. `1,2500` is 1.25. "Spaces at either end" is any white space there, tabs included.

**Prices** are rounded to the nearest cent before anything else, half up (`1.005` is $1.01, `1.004` is $1.00), and the range is checked on the rounded value: a premium typed as `0.004` rounds to $0.00 and is refused. **Counts** must be whole numbers as typed: `3` and `3.0` are 3; `3.5` is refused.

An input that the picked path does not use is neither read nor checked: it cannot block a result. Every bad box the path uses is marked at once. When the put strike is good, a put premium is compared with it after both are rounded to the cent (`49.996` against $50.00 is $50.00 and refused).

**Opening state:** path 3 (still holding), `Kp` $50.00, `Pp` $1.00, `Np` 3, `Kc` $51.00, `Pc` $0.75, `Nc` 4, `S` $45.00.

Picking another path keeps every number as typed. "Back to the example" puts every number back to the opening state and keeps the picked path.

## The figures

Prices are held in whole cents a share. Because one contract is 100 shares, **cents a share equal dollars a contract**, so every figure below is a whole number of dollars and nothing is ever rounded after the inputs.

1. **Put premium** = `Np × Pp`, in dollars a contract (`Pp` in cents a share).
2. **Call premium** = `Nc × Pc` on paths 2 and 3; **0** on path 1.
3. **Premium collected** `X` = put premium + call premium.
4. **Cycles** `N` = `Np` on path 1; `Np + Nc` on paths 2 and 3. One cycle is one option, from the day it is sold to the day it expires or is exercised.
5. **Stock result** `Y`:
   - path 1: **0**;
   - path 2: `(Kc − Kp)`, in cents a share = dollars a contract;
   - path 3: `(S − Kp)`, the same way. On this path the shares are still held, so the result is their value at `S` against the `Kp` paid.
6. **Net** `Z` = `X + Y`.
7. **Cash set aside for each put** = `Kp` in cents a share, read as dollars a contract (the strike times 100 shares).
8. **Breakeven** (path 3 only): the stock price at which the net is zero, `B = Kp − X / 100` in dollars a share (in cents a share: `Kp` in cents minus `X`). When `B` is at or below $0.00, there is no breakeven figure (the module holds none): the premium alone covers the whole strike.

## How each figure is printed

- **Dollars a contract** (figures 1 to 3, 5 to 7): whole dollars with a comma between thousands, no cents: `$600`, `$5,000`, `$1,234,567`.
- **Signed dollars** (the stock result and the net): `+$100`, `−$500` with a minus sign (U+2212), and `$0` with no sign. In the headline and the result line on the page, a word joiner (U+2060, invisible) sits between the sign and the `$`, so a line never breaks between them; the text a reader sees is the same.
- **Dollars a share** (the strikes, premiums, `S`, the breakeven): two decimals with a comma between thousands: `$1.00`, `$44.00`, `$1,250.50`.
- **Counts:** `1 cycle`, `7 cycles`; `1 put`, `3 puts`; `1 call`, `4 calls`.

## The result line

The PM's wording, word for word with the figures filled in:

> Premium collected: `X` over `N` cycles. Stock result: `Y`. Net: `Z`, on your inputs.

`X` unsigned, `Y` and `Z` signed. "cycles" is "cycle" when `N` is 1. The page never uses the words income, yield or return, and prints no annualized figure.

At the opening state: put premium $300, call premium $300, `X` $600, `N` 7, `Y` −$500, `Z` +$100, cash set aside $5,000, breakeven $44.00. The line reads: *Premium collected: $600 over 7 cycles. Stock result: −$500. Net: +$100, on your inputs.*

## The headline

`Premium X. Stock Y.` with `X` unsigned and `Y` signed: *Premium $600. Stock −$500.*

## The why sentence, chosen by rule

- **Path 1:** "No put was assigned, so the premium is the whole result."
- **Path 2**, comparing `Kc` with `Kp`:
  - `Kc > Kp`: "The shares cost `Kp` and went at `Kc`, so the stock added `|Y|`."
  - `Kc = Kp`: "The shares cost `Kp` and went at `Kc`, so the stock added nothing."
  - `Kc < Kp`: "The shares cost `Kp` and went at `Kc`, so the stock took `|Y|`."
- **Path 3**, comparing the stock result with the premium:
  - `Y > 0`: "The stock is above the `Kp` paid, so it adds `|Y|` to the premium."
  - `Y = 0`: "The stock is back at the `Kp` paid, so the net is the premium."
  - `Y < 0` and `|Y| > X`: "The stock's fall, `|Y|`, is bigger than all the premium together, `X`."
  - `Y < 0` and `|Y| = X`: "The stock's fall, `|Y|`, is exactly all the premium together."
  - `Y < 0` and `|Y| < X`: "The premium, `X`, still covers the stock's fall of `|Y|`."

`|Y|` and `X` are printed unsigned in whole dollars a contract; `Kp` and `Kc` in dollars a share. A net of zero prints `$0`.

## The other lines

- **Cash set aside**, every path: "`$cash` while a put is open: the strike times 100 shares."
- **Breakeven**, path 3 only: when `B > 0`, "The net is zero if the stock ends at `B`: the put strike less all the premium, per share, often called the adjusted cost basis." When `B ≤ 0`, "The premium adds up to the whole put strike or more, so the net does not fall below zero at any stock price."

- **Note**, path 3 only, when `S` is above `Kc`: "At `S`, a `Kc` call would be exercised at expiration, so the shares would go at `Kc`. Pick Called away to see that." The figures are unchanged: the page still values the shares at `S`, as typed, and says beside it that a call at that strike would have taken them. When `S` is at or below `Kc` there is no note.

## The bad-input messages

Each bad box is marked on its own, under it; the page keeps the last good result and says so in one line under the boxes: "One of these numbers is out of range. The page still shows the last numbers that worked." Step 1 says it too, above the path sentence: "A number in Step 2 is out of range for this path. The figures below are the last ones that worked." (A path switch can land on a bad box; the pressed chip then sits over the last good result.)

| Box | Message |
|---|---|
| Put strike, call strike | "Type a price above $0 and up to $100,000." |
| Put premium | "Type a premium above $0 and below the put strike." |
| Call premium | "Type a premium above $0 and up to $100,000." |
| Puts sold, calls sold | "Type a whole number from 1 to 52." |
| Stock price at the end | "Type a price from $0 up to $100,000." |
| Any box with `1,250`-style input | "Type it without a comma, like 1250." |

When the put strike itself is bad, the put premium is checked against its own range only (above $0, up to $100,000), never against a bad strike.

## The waterfall

Four bars, left to right: **Puts** (from 0 up by the put premium), **Calls** (from there up by the call premium; a $0 bar on path 1), **Stock** (from `X` up or down by `Y`; a $0 bar on path 1), **Net** (a total, from 0 to `Z`). Premium bars and a positive stock bar wear the gain colour, a negative stock bar the loss colour, the net bar the total colour. Each bar's label is its own amount, signed: `+$300`, `−$500`, and `$0` with no sign when zero (the net bar's amount is `Z` itself).

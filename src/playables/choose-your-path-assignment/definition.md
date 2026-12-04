# Choose your path: assignment — the definition

The page's math and its paths in words, with no code. The module (`assignment.mjs`) follows this file; the separate checker works from this file alone (blog-playables-routine.md §2 step 6). The PM reads the branch text before the page merges (blog-playables-routine.md §4).

## What it teaches

Assignment is not a pick. A put that ends its expiry day in the money is normally used, and its seller pays the strike for 100 shares. The seller's picks come before it (close the put out first) and after it (keep the shares, exit them, or write a call on them), and each pick ends somewhere different. Keeping the shares and exiting them show the same result at the same price: exiting fixes it, keeping leaves it moving with the stock.

## The reader's input

None typed. The reader only picks a path at each step. Every figure comes from one fixed sample scenario, worked by one function, never typed into the text. Every branch is the reader's pick; nothing is left to chance and no live data is read.

## The scenario (a sample, not a quote)

| Name | Meaning | Sample value |
|---|---|---|
| `K` | the put's strike, per share | $50.00 |
| `P` | the premium the reader took in for the put, per share | $1.20 |
| `C` | the stock's price at the close on expiry day (Friday) | $48.00 |
| `O` | the stock's price at Monday's open | $48.00 (the sample has it open where it closed) |
| `B` | the price, per share, to close the put out before the close | $2.05 |
| `CK` | the strike of the call written on Monday, one week out | $52.00 |
| `CP` | the premium that call brings in, per share | $0.60 |
| `N` | shares per contract (one contract) | 100 |
| — | the company | "Sample Co." |

**A scenario is refused** (the module throws, so the page cannot build) unless every price is a finite number above 0 with at most two decimals; `C < K` (the put is in the money at the close); `B ≥ K − C` (closing it out costs at least what it is in the money); `P < K`; `CK > O` (the call's strike is above Monday's price); `CP < K − P` (the call's premium is below the cost a share, so the cost after both premiums stays above 0); and `N` is a whole multiple of 100, at least 100.

## The figures

All arithmetic is done in whole cents, so nothing drifts. Per-share prices print with two decimals and a thousands comma (`$48.80`, `$1,250.00`). Totals print as whole dollars with a thousands comma (`$120`, `$5,000`): every price is whole cents and `N` is a multiple of 100, so a total is always whole dollars. A count of shares prints with a thousands comma (`100`, `1,000`), and a tile of no shares prints `0`. Figures 7, 10, 13 and 14 are gains or losses and print with a sign before the `$`: `+` for zero or more (`+$0`, `+$380`), a real minus (U+2212) for less than zero (`−$80`). The other figures print unsigned. Inside a sentence an invisible word joiner (U+2060) sits between the sign and the `$`, so a signed figure never breaks across two lines; in a figure tile there is none. A gain is in the gain colour and a loss in the loss colour; nothing else is coloured.

| # | Figure | Formula | Sample |
|---|---|---|---|
| 1 | How far the put is in the money | `K − C` per share | $2.00 |
| 2 | Premium taken in | `P × N` | $120 |
| 3 | Paid on assignment | `K × N` | $5,000 |
| 4 | Cost a share after the premium | `K − P` | $48.80 |
| 5 | Paid after the premium | `(K − P) × N` | $4,880 |
| 6 | Shares' value at Monday's open | `O × N` | $4,800 |
| 7 | Result at Monday's open (kept or let go) | `(O − (K − P)) × N` | −$80 |
| 8 | Paid to close the put out | `B × N` | $205 |
| 9 | Part of that above how far it was in the money | `(B − (K − C)) × N` | $5 |
| 10 | Result of closing the put out | `(P − B) × N` | −$85 |
| 11 | Premium the call brings in | `CP × N` | $60 |
| 12 | Cost a share after both premiums | `K − P − CP` | $48.20 |
| 13 | Result if the shares are called away | `(CK − (K − P − CP)) × N` | +$380 |
| 14 | Worth at Monday's open after the call, against the cost | `(O − (K − P − CP)) × N` | −$20 |

## The paths

Two steps and four endings. A step has a "What happened" line (from the second step on), a heading, one given line and two or three choices, each a bold name and one plain line. An ending has its "What happened" line, a heading and two or three figure tiles. The map lists every step by its one-line summary, every pick, and every ending with its summary.

**Step 1: Friday, expiry day.**
- Summary: the put is (fig. 1) in the money at the close.
- Heading: the put expires at today's close, (fig. 1) in the money. Which path next?
- Given: the reader sold 1 put on Sample Co. with a (K) strike, for (P) a share, (fig. 2) in all; Sample Co. is at (C) going into the close.
- Choices: **Leave it open** (the put runs to the close) → Step 2. **Close it out** (pay (B) a share, (fig. 8) in all, to end it before the close) → Ending A.

**Step 2: Monday morning.**
- What happened: the put ends (fig. 1) in the money, so it is used; the reader is assigned and pays (K) a share for (N) shares, (fig. 3) in all; the (fig. 2) premium stays theirs, so the shares cost (fig. 4) each.
- Summary: Monday, (N) shares at a cost of (fig. 4) each.
- Heading: Monday morning, (N) shares of Sample Co. are in the account. Which path next?
- Given: Sample Co. opens at (O) (with ", where it closed" only when O equals C); the shares are worth (fig. 6) against (fig. 5) paid after the premium: (fig. 7).
- Choices: **Keep the shares** → Ending B. **Exit at the open** (all (N) go at (O)) → Ending C. **Write a call on them** (a premium for agreeing to part with them at (CK)) → Ending D.

**Ending A: closed out.** What happened: the reader pays (B) a share, (fig. 8), to close the put; of the (B), (fig. 1) is how far the put was in the money and (fig. 9 ÷ N, a per-share price, $0.05 in the sample) is the rest of its price; the (fig. 2) premium covers part of the (fig. 8). Heading: no shares, the put is closed. Tiles: (fig. 10) "result on the put", a loss or gain by its sign; 0 "shares held".

**Ending B: kept.** What happened: the reader keeps the shares; their value moves with Sample Co. from here, up or down. Heading: you hold (N) shares. Tiles: (fig. 4) "your cost a share, after the premium"; (fig. 7) "worth at (O), against your cost", coloured by its sign; (N) "shares held".

**Ending C: exited.** What happened: the shares go at (O), (fig. 6) in all; the reader paid (fig. 3) and kept the (fig. 2) premium; the result is (fig. 7). Heading: you hold no shares. Tiles: (fig. 7) "result", coloured by its sign; 0 "shares held".

**Ending D: a call written.** What happened: a (CK) call one week out brings in (CP) a share, (fig. 11); the cost drops to (fig. 12) a share; if Sample Co. ends above (CK) when the call expires, the shares are called away at (CK) and the result is (fig. 13), however far above (CK) it goes: while the call is open, that is the most the shares can bring; otherwise the shares stay and the (fig. 11) is the reader's. Heading: you hold (N) shares with a (CK) call written on them. Tiles: (fig. 12) "your cost a share, after both premiums"; (fig. 14) "worth at (O), against your cost", coloured by its sign, so this ending is measured at Monday's price like the others; (fig. 13) "result if called away at (CK)", coloured by its sign. Map summary: kept (N) shares and wrote a (CK) call: cost (fig. 12), (fig. 14) at (O), (fig. 13) if called away.

## The round line, the trail and the endings count

The kit part's rules: "Step N" on a step (N = picks so far + 1), "This path ended" on an ending, "Endings reached: k of 4" for this visit only. The trail lists the picks so far, in order, from step 2. "Back one step" undoes the last pick and keeps the endings found; "Try another path" returns to step 1 and keeps the count.

## The lesson (shown after the first ending, printed with script off)

1. Assignment is not a pick: a put that ends expiry in the money is normally used, and its seller pays the strike.
2. The picks come before it and after it, and the map shows all four endings.
3. Keeping and exiting both show (fig. 7) at (O): exiting fixes it, keeping leaves it moving with the stock.
4. Closing out came to (fig. 10); taking the shares and exiting at the open came to (fig. 7) ("an unchanged open" when O equals C, else "a (O) open"). When O equals C and the two differ, the gap between them, printed unsigned, is (fig. 9): what the put cost above how far it was in the money. When O differs from C, or the two are equal, that sentence is left out. Taking the shares also carries them over the weekend, and Monday's open can be anywhere.
5. A put can also be assigned before its expiry date; the page follows the usual case, expiry day.

## Words

No step or ending says which path to take. The page's rendered text carries none of: buy, sell, recommend, suitable, suitability, advice, advise, "you should".

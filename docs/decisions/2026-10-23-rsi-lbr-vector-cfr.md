# RSI: an exploitability ruler (LBR) and a full-width vector CFR+ trainer

Status: **ACCEPTED 2026-10-23 and locked.** sunwoo said "try them" to three proposals: (1) local best response (LBR) as a hold'em exploitability measure, (2) a vectorised full-width CFR+ trainer with public chance sampling, (3) a better card abstraction. This record covers (1) and (2). (3) runs only if (2) fails, under its own record. Nothing here had been run when it was written.

## Why

- Every hold'em result so far is one blueprint against another. That says "beats that blueprint", not "harder to exploit". There is no hold'em exploitability tool, and because the abstraction forgets past buckets, an exact best response is not well defined. LBR (Lisý and Bowling 2017) gives a sampled lower bound on how much a simple exploiter wins.
- On Leduc, full-width CFR+ reached about 100 times lower exploitability than the sampled trainer at the same iteration count, and round 5 found the sampled trainer's short runs sit at a sampling-noise floor. Sampling only the public cards and updating every private hand at once removes most of that noise.

## (1) LBR, unit `lbr`

- Plays the **abstract game** (`abstract-holdem.ts`, real cards), so it measures the blueprint's own strategy, not the `HoldemEngine` translation or the `HeuristicBot` fallback. A key missing from the file plays uniformly over legal actions, and the count of such lookups is reported.
- The exploiter calls or checks preflop (never folds, never raises). From the flop on, at each of its decisions it keeps the opponent's range over all live hole-card combos, updated by Bayes with the blueprint's action probabilities, and picks the action with the highest estimated value among fold, check/call, and each legal raise size: fold is the loss of its contribution; check/call assumes the hand is checked down; a raise uses the range's fold probability at the next node and the equity against the calling part of the range. Equity is computed by sampled run-outs (exact on the river).
- Output: exploiter winnings in bb/100 with standard error, both seats, paired deals. **Larger means more exploitable.**
- Gates: unit tests for range updating, equity against brute force on small cases, and fold accounting; a sanity check that a uniform-random blueprint is far more exploitable than the shipped one.

## (2) Vector CFR+, unit `vcfr`

- New trainer that produces a `BlueprintFile` with exactly the keys `abstract-holdem.ts` would produce (same `infoSet` strings), so `BlueprintBot`, `rsi-h2h.ts` and LBR work unchanged. A test checks key and utility agreement with the abstract game on random deals.
- Each iteration samples one 5-card board, walks the public betting tree once with reach vectors over all 1326 hole-card combos per player, and handles card conflicts at terminals. Strategy per key comes from regret matching on the key's summed regrets. CFR+ regret floor, linear averaging. Alternating updates.
- Same game settings as the shipped trainer (20 bb, 8 buckets, bet cap 3, bucket abstraction).

## What is measured and what passes

| Item | Value |
|---|---|
| Wall-time budget for the candidate | at most 900 s of training at 20 bb (r6c's 200k run took 881 s) |
| Head-to-head | the vector CFR+ blueprint against r6c's 20 bb blueprint (`r6c-200k.json`), 12,000 duplicate pairs: mean at least 10 bb/100 and one-sided 95% lower bound above 0; fresh 12,000-pair retest with lower bound above 0 |
| LBR | LBR of the candidate may not exceed r6c's by more than 2 standard errors of the difference |
| Reported, not gates | LBR for the default, b-discount, r6c and candidate blueprints; training seeds 2 and 3 if it passes |

If (2) fails, the result is recorded and (3) gets its own record. LBR results are reported whatever happens. Nothing ships from this; replacing shipped blueprints is a separate PR and sunwoo's decision.

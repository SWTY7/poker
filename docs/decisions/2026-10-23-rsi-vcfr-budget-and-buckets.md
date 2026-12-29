# RSI: vector CFR+ with a longer budget, and finer card buckets

Status: **ACCEPTED 2026-10-23 and locked.** sunwoo said "do both" to: (A) a longer vector CFR+ budget, (B) the card-abstraction step. Nothing here had been run when it was written.

## Budgets are iteration counts

The runs share one machine, so wall time is not a fair budget. One vector CFR+ iteration (one board, both players) is the unit. 830 iterations is what the 900 s run on an idle machine reached (`docs/decisions/2026-10-23-rsi-lbr-vector-cfr.md`).

## (A) Longer budget

- Vector CFR+, 20 bb, 8 buckets, seed 20260919, **3,320 iterations** (4 x 830, about an hour on an idle machine).
- Head-to-head against r6c's blueprint (`r6c-200k.json`), 12,000 pairs: mean at least 10 bb/100 and one-sided 95% lower bound above 0, then a fresh 12,000-pair retest with lower bound above 0.
- Note: this gives the candidate about 4 times r6c's training time. A pass means "vector CFR+ with an hour beats r6c with 15 minutes", and is reported that way.

## (B) Finer card buckets

The existing buckets already use E[HS^2] (an expected-squared-strength percentile), which is partly potential-aware. The cheapest real change is more buckets per street, which the existing `HoldemOptions.buckets`, `BlueprintBot` and vector CFR+ already support with no new code. Vector CFR+'s cost per iteration barely depends on the bucket count, while sampled MCCFR's would grow, which is why this pairs with the new trainer.

- Vector CFR+, 20 bb, **16 buckets** and **32 buckets**, 830 iterations each (same compute as the 8-bucket 900 s run).
- Each against r6c, same rule as (A), with retest.
- Reported, not a gate: each against the 8-bucket vector CFR+ blueprint (`vcfr-900.json`), to isolate the effect of the abstraction from the trainer.
- Reported: file size, because more buckets mean more keys (16 buckets: about 1.5 MB at 20 bb, against 0.86 MB for 8).

Distribution-aware clustering (earth mover's distance over equity histograms) is a larger build that touches the runtime bucketing in `BlueprintBot`. It is not part of this record; it would get its own if (B) shows that finer buckets help.

Nothing ships from this. Replacing shipped blueprints is a separate PR and sunwoo's decision.

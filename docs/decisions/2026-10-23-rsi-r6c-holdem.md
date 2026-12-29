# RSI: test r6c in hold'em against b-discount

Status: **ACCEPTED 2026-10-23 and locked.** sunwoo said "run it" to the offer to test `src/gto/variants/candidates/r6c.ts` in hold'em. Nothing here had been run when it was written.

## Why

r6c failed the toy gate on one cell only (Kuhn at 100 iterations, 1.14 against the 1.10 cap), with large gains on the long toy runs (Kuhn 10,000 at 0.70, Leduc 5,000 at 0.76, select geomean 0.8882). Hold'em trains for 200,000 iterations or more, so the long-run behaviour is the one that matters there. This test asks only that question. **It does not promote r6c in the toy ledger**; a toy-gate failure stays recorded as a failure.

## Test (the Phase 2 rule, unchanged)

| Item | Value |
|---|---|
| Arms | A: b-discount blueprint already trained (20 bb, 200,000 iterations, seed 20260919, `B-lazy-200k.json`). B: r6c, same settings, eager, through `scripts/rsi-train-holdem.ts` |
| Comparison | `scripts/rsi-h2h.ts`, 12,000 duplicate pairs, B against A |
| Pass | mean at least 10 bb/100 and one-sided 95% lower bound above 0 |
| Fresh retest | 12,000 new pairs, lower bound above 0 |
| Robustness (reported, not a gate) | if it passes, training seeds 2 and 3 for both arms |
| Push/fold check | if it passes, 10 bb at 400,000 iterations, agreement may not drop by more than 0.02 against b-discount's 10 bb file |

A pass would mean r6c beats b-discount heads-up at 20 bb. Nothing ships from this; replacing shipped blueprints is a separate PR and sunwoo's decision.

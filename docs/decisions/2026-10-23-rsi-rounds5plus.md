# RSI: more search rounds (round 5 onward)

Status: **ACCEPTED 2026-10-23 and locked.** sunwoo asked: "continue rsi? just more rounds". Round 4's record allowed exactly one round, so further rounds need this record. Nothing in it had been run when it was written.

## Rules

- **Everything from the round 4 record still applies:** champion b-discount (or whoever is promoted), the Phase 1 promotion numbers (select geomean at most 0.90, no cell above 1.10, at least 5 of 6 better, held-out at most 1.00, fresh retest at most 0.93, simplicity within 3%), and the added hold'em gate (at least 10 bb/100 with lower bound above 0, then a fresh retest with lower bound above 0, against the champion's blueprint).
- **Rounds:** 4 proposers per round, at most 4 rounds (5 to 8). Stop after 2 rounds in a row with no promotion.
- **Seeds:** each round uses its own select seed block (`--round N`), so repeated tuning cannot fit one fixed set of seeds.
- **Building on near-misses is allowed.** A proposer may start from any earlier candidate file in `src/gto/variants/candidates/`. Each round's brief lists what failed before.

If nothing passes, the result is "no gain" and the champion stays.

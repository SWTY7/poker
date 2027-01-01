# Heads-up blueprints: vector CFR+ at 3,320 iterations, against the files the game ships

Status: **ACCEPTED 2027-01-01 and locked.** sunwoo approved the newer training method at about 4 times the computing, as its own PR. Nothing here had been measured when it was written.

## Why

`2026-10-23-rsi-vcfr-budget-and-buckets.md` trained 8-bucket vector CFR+ for 3,320 iterations at 20 bb and it beat r6c, the best older candidate, by +17.65 +/- 3.62 bb/100 and +13.91 +/- 3.61 on fresh deals (ledger entries of that date). At equal computing time (830 iterations) it did not pass, and 16 and 32 buckets did not pass either. That test was against r6c, which the game does not use. This one is against the files the game loads today, and adds 10 bb.

## What is trained

| Item | Value |
|---|---|
| Trainer | `trainVectorCfr` through the new `scripts/train-heads-up-vector.ts` (saves every 100 iterations; `tests/gto/vector-cfr-resume.test.ts` shows a resumed run ends bit for bit where an unbroken one does) |
| Depths | 20 bb and 10 bb. 40 bb only if both are finished and measured and there is time. 75 bb is left alone |
| Settings | 8 buckets, bet cap 3, 3,320 iterations, seed 20260919, every information set its player reached at least once is kept |
| One run per depth | No second seed, no longer run and no other setting is tried if a depth fails |

The 20 bb run repeats the earlier run's settings exactly, so it should give the same strategy. Its hash is compared with the ledger's (`5c68ecb1...`) as a check on the trainer.

## Test

Arm A is the file shipped on main today. Arm B is the new file.

| Item | Value |
|---|---|
| A, sha256 | 10 bb `89dd6fbda11f...`, 20 bb `538c318f041d...`, 40 bb `bb89bb1573e7...` |
| Play | `scripts/heads-up-compare.ts h2h`: both files through `BlueprintBot`, 12,000 duplicate pairs (each deal played with B in both seats), stacks reset to the trained depth every hand |
| First test | mean at least 10 bb/100 **and** one-sided 95% lower bound above 0 |
| Fresh retest | 12,000 new pairs, lower bound above 0. Run only if the first test passes |
| Real bots | only for a depth that passed both. `heads-up-compare.ts bots`: `PsychBot` with the preflop books and the four-depth `BlueprintSetBot`, as the game builds them. One side has today's set, the other the same set with this one depth replaced. 280 tables of 50 duplicate pairs (14,000 pairs), 40 tables for each character in `CAST`; both seats of a table have the same randomised character. Standard error is taken over tables, because tilt and reads carry over between hands of one table |
| Real bots, fail | the new side loses by more than 2 standard errors |
| Reading | 40 sample hands of real bots per depth, read for absurd play: folding a very strong hand, all-in with nothing for no reason. A pattern of it that today's set does not show fails the depth |

Deal seeds, none used before by training, tuning or a test:

| Depth | First | Retest | Real bots | Sample hands |
|---|---|---|---|---|
| 20 bb | 1,200,000,000 on | 1,201,000,000 on | 1,230,000,000 on | 1,240,000,000 on |
| 10 bb | 1,210,000,000 on | 1,211,000,000 on | 1,231,000,000 on | 1,241,000,000 on |
| 40 bb | 1,220,000,000 on | 1,221,000,000 on | 1,232,000,000 on | 1,242,000,000 on |

## Reported, not a gate

- r6c at 20 bb, retrained with its own settings (200,000 iterations, seed 20260919), against today's file and against the new file, on 12,000 pairs from 1,250,000,000 on.
- The new file between trained depths, where `BlueprintSetBot` also uses it: 7 and 13 bb for the 10 bb file, 15 and 28 bb for the 20 bb file, 12,000 pairs each from 1,260,000,000 on.

## What happens then

- **Pass:** that depth's JSON replaces `src/gto/holdem/blueprint-<depth>.json` in the PR. A file more than 10% bigger than the old one is called out in the PR.
- **Fail:** that depth keeps today's file. The numbers are reported and nothing is retried with other settings.
- No depth passing still ends in a PR with this record, the save-and-resume trainer and the numbers.

Results go in this file below the line, not in the RSI ledger: this is not an RSI candidate. The rule above is not edited after the first measuring run.

---

# Results

B minus A, bb/100 ± one standard error, 12,000 duplicate pairs each.

## 10 bb

Trained 3,320 iterations in 1,612 s (one process, two others running).

| Test | Result | 95% lower bound | Rule |
|---|---|---|---|
| First | +14.23 ± 2.28 | +10.48 | pass |
| Retest | +14.08 ± 2.29 | +10.32 | pass |
| Played at 7 bb | −1.59 ± 1.63 | −4.27 | not a gate; no clear difference |
| Played at 13 bb | +17.42 ± 3.00 | +12.48 | not a gate |

Reading: 40 sample deals, each with the new set on the button and then in the big blind. No absurd pattern in the new set. A few loose calls led to a count over 8,000 more deals in both seatings (16,000 hands, seeds from 1,241,001,000 and 1,241,006,000, corrected ids):

| Of about 52,500 decisions each | New | Today |
|---|---|---|
| River calls with at most 15% equity against a random hand | 20 | 21 |
| River calls with at most 25% | 71 | 84 |
| Calls of 3 bb or more with at most 40% | 852 | 935 |
| Postflop folds with at least 80% | 8 | 8 |
| Preflop folds with at least 62% | 6 | 2 |
| All-ins with at most 35% | 528 | 563 |

Real bots, 280 tables, 14,000 pairs: **+2.61 ± 1.93**. Not weaker, so it passes, but this is not a clear gain either: most of the gain between the bare strategies does not show in the bots people play. By character (40 tables each): Marlowe −4.5 ± 5.7, Vera −1.0 ± 5.4, Rex +0.3 ± 4.5, Iris +16.5 ± 6.0, Dorothy −4.2 ± 3.8, Bunny +6.3 ± 5.0, Ambrose +4.8 ± 4.5. Folds with at least 80% equity: 34 new, 30 today, of about 91,000 decisions each.

**Correction to the tool, not to the rule.** The first run of this test gave +0.42 ± 2.15. A review then found that player ids followed the seat while the bots swapped seats every hand, so each bot's reads mixed both players, which cannot happen in the game. The ids now stay with the bot, and the same deals were played again. Both runs pass; the corrected one counts.

File: 506,214 bytes, was 524,376 (−3.5%). **Verdict: passes, ships.**

## r6c at 20 bb

Against today's file: +19.61 ± 4.20, lower bound +12.71 (not a gate).

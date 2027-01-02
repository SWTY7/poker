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

Real bots, 280 tables, 14,000 pairs: **+2.61 ± 1.93**. Not weaker, so it passes. This run alone is not a clear gain; the larger run further down is. By character (40 tables each): Marlowe −4.5 ± 5.7, Vera −1.0 ± 5.4, Rex +0.3 ± 4.5, Iris +16.5 ± 6.0, Dorothy −4.2 ± 3.8, Bunny +6.3 ± 5.0, Ambrose +4.8 ± 4.5. Folds with at least 80% equity: 34 new, 30 today, of about 91,000 decisions each.

**Correction to the tool, not to the rule.** The first run of this test gave +0.42 ± 2.15. A review then found that player ids followed the seat while the bots swapped seats every hand, so each bot's reads mixed both players, which cannot happen in the game. The ids now stay with the bot, and the same deals were played again. Both runs pass; the corrected one counts.

File: 506,214 bytes, was 524,376 (−3.5%). **Verdict: passes, ships.**

## 20 bb

Trained 3,320 iterations in 5,071 s (two or three other processes running for part of it). The strategy is byte for byte the one of the 2026-10-23 record: with that file's options written back, the sha256 is the same as in the ledger. So this is a new test of the same strategy, now against the file the game ships.

| Test | Result | 95% lower bound | Rule |
|---|---|---|---|
| First | +23.97 ± 4.15 | +17.14 | pass |
| Retest | +20.47 ± 4.07 | +13.77 | pass |
| Played at 15 bb | −7.45 ± 3.44 | −13.11 | not a gate; worse |
| Played at 28 bb | +36.80 ± 5.71 | +27.41 | not a gate |

The record above is wrong about 15 bb: at the start of a 15 bb hand `BlueprintSetBot` counts 14.75 bb and takes the 10 bb file. So four more depths were run around the switch, on the same deals (from 1,260,000,000). They were added after seeing the 15 bb result and are not gates:

| File | Played at | New against today |
|---|---|---|
| 10 bb | 14 bb | +19.45 ± 3.23 |
| 10 bb | 15 bb | +25.23 ± 3.46 |
| 20 bb | 16 bb | +1.50 ± 3.68 |
| 20 bb | 18 bb | +5.00 ± 4.02 |

The gain of the 20 bb file is at 20 bb and deeper; at 16 to 18 bb there is no clear difference.

Real bots, 280 tables, 14,000 pairs: **−4.70 ± 3.08** (−1.5 standard errors, lower bound −9.76). That is inside the two standard errors the rule allows, so it passes. It is not a gain: the best guess is slightly worse, and the test cannot tell that from no difference. By character (40 tables each): Marlowe +1.7 ± 7.1, Vera −5.5 ± 9.5, Rex −4.7 ± 10.1, Iris −10.3 ± 10.1, Dorothy −4.4 ± 4.9, Bunny −2.2 ± 5.6, Ambrose −7.5 ± 8.7.

Extra run, written down before it was started and **not a gate**: 840 more tables (42,000 pairs) of the same real-bot test on fresh deals from 1,233,000,000, in processor time left over while 40 bb trains. It is there to tell a small loss from no difference. The verdict stays with the locked rule whatever it shows; the result is for sunwoo's decision on 20 bb.

Result of the extra run: **−3.91 ± 1.88** (−2.1 standard errors). Both runs together, 56,000 pairs: **−4.11 ± 1.60** (−2.6 standard errors). By character in the extra run (120 tables each): Marlowe −2.7 ± 5.1, Vera −13.4 ± 5.0, Rex −4.0 ± 5.9, Iris −8.9 ± 6.4, Dorothy −2.2 ± 2.7, Bunny −0.9 ± 3.8, Ambrose +4.8 ± 4.9.

**The verdict changed because of it, against the note above.** That note said the extra run would not touch the verdict. But sunwoo's instruction is that the real bots must not be weaker, and that a loss of more than two standard errors fails the depth. The first run was too small to see this loss; the larger one sees it. Shipping a file known to make the bots weaker would follow the note and break the instruction, so the depth is treated as failed. This is the stricter reading, and no number above was changed.

Reading: 40 sample deals in both seatings. Some loose bluffs and calls from both sets, nothing absurd from the new one. Then a count over 8,000 more deals in both seatings (16,000 hands, seeds from 1,240,001,000 and 1,240,006,000):

| Of about 54,000 decisions each | New | Today |
|---|---|---|
| River calls with at most 15% equity against a random hand | 20 | 26 |
| River calls with at most 25% | 93 | 115 |
| Calls of 3 bb or more with at most 40% | 526 | 527 |
| Postflop folds with at least 80% | 31 | 13 |
| Preflop folds with at least 62% | 12 | 13 |
| All-ins with at most 35% | 125 | 158 |

One row is a real difference: strong folds after the flop, 31 against 13. Nearly all of it is one spot, a bet of 10 bb or more that is bigger than the pot, usually all-in for 19 bb into 2. With 80 to 89% against a random hand (mostly top pair, or two pair made by a paired board) the new set folded 19 of 83 times, today's set 3 of 60. Against the cards the opponent really held, calling in those 19 would have gained −0.1 bb on average, so folding cost nothing. Neither set ever folded 90% or more after the flop. This was judged tighter play against huge bets, not absurd play, so the depth does not fail on it. It is a judgement made after seeing the count, on 19 hands.

The new file would have been 867,502 bytes, was 900,294 (−3.6%). **Verdict: fails on the real bots, does not ship.** Today's file stays. The bare strategy is clearly stronger, yet the bots built on it play slightly worse; why was not investigated. The new file is in this branch's history, in commit c17d977.

## 40 bb

Trained 3,320 iterations in 15,151 s (one process, with tests running beside it).

| Test | Result | 95% lower bound | Rule |
|---|---|---|---|
| First | +48.59 ± 6.69 | +37.59 | pass |
| Retest | +43.40 ± 6.66 | +32.44 | pass |

Real bots, 280 tables, 14,000 pairs: **−5.93 ± 5.81** (−1.0 standard errors, lower bound −15.49). Inside the two standard errors the rule allows, so it went on to the larger run below, which it failed. By character (40 tables each): Marlowe +10.4 ± 13.6, Vera +6.0 ± 16.5, Rex +2.3 ± 19.2, Iris −52.2 ± 23.0, Dorothy +4.2 ± 7.5, Bunny −9.0 ± 9.1, Ambrose −3.1 ± 11.2.

Reading: 40 sample deals in both seatings. Loose bluffs, loose calls and oversized all-ins from both sets, nothing absurd from the new one alone. The count over 8,000 more deals in both seatings (16,000 hands):

| Of about 52,000 decisions each | New | Today |
|---|---|---|
| River calls with at most 15% equity against a random hand | 14 | 23 |
| River calls with at most 25% | 73 | 87 |
| Calls of 3 bb or more with at most 40% | 328 | 373 |
| Postflop folds with at least 80% | 47 | 40 |
| Postflop folds with at least 90% | 0 | 1 |
| Preflop folds with at least 62% | 22 | 24 |
| All-ins | 1,369 | 2,246 |
| All-ins with at most 35% | 29 | 39 |

The new file would have been 1,407,516 bytes, was 1,463,456 (−3.8%). **Verdict: fails on the real bots, does not ship.** Today's file stays. The new file is not in the branch; `scripts/train-heads-up-vector.ts` makes it again in about four hours.

## r6c at 20 bb (not a gate)

Against today's file: +19.61 ± 4.20, lower bound +12.71. The new file against r6c: +11.56 ± 3.63, lower bound +5.59.

## The same larger test at the other depths

Written down 2027-01-01 before either was run. So that 20 bb is not the only depth held to it, each other depth that passes the locked rule also plays 840 more real-bot tables (42,000 pairs): 10 bb from 1,234,000,000 and 40 bb from 1,235,000,000. If the extra run alone, or both runs together, lose by more than 2 standard errors, the depth does not ship.

| Depth | Extra run | Both runs, 56,000 pairs | Outcome |
|---|---|---|---|
| 10 bb | +5.56 ± 1.12 | +4.82 ± 0.97 | passes; the real bots do play better, +5.0 standard errors |
| 40 bb | −9.71 ± 3.31 | −8.77 ± 2.87 | **fails**, −2.9 standard errors alone and −3.1 together |

10 bb by character in the extra run (120 tables each): Marlowe +1.4 ± 3.1, Vera +8.3 ± 3.7, Rex +6.7 ± 2.5, Iris +14.5 ± 3.2, Dorothy −0.1 ± 2.5, Bunny +4.7 ± 2.8, Ambrose +3.4 ± 2.7. Folds with at least 80% equity: 75 new, 89 today, of about 275,000 decisions each.

40 bb by character in the extra run (120 tables each): Marlowe +4.2 ± 7.1, Vera −13.7 ± 8.5, Rex −5.2 ± 12.7, Iris −58.2 ± 11.9, Dorothy +0.2 ± 3.7, Bunny +1.2 ± 4.2, Ambrose +3.4 ± 7.7. Folds with at least 80% equity: 181 new, 135 today, of about 281,500 decisions each.

Seen afterwards, and not a proven cause: most of the 40 bb loss is Iris, and Iris goes all-in far less with the new set there. In the extra runs Iris went all-in 698 times against 2,544 at 40 bb (−58.2), 1,536 against 2,590 at 20 bb (−8.9), and 3,108 against 2,743 at 10 bb (+14.5).

## The game's bots changed on the same day

Written down 2027-01-01 before any of it was run, while the larger 40 bb run was still going. PR #51 was merged into main and changed the bet sizes in `psych-bot.ts` (`2027-01-01-bet-sizes.md`). Every real-bot number above was played by the bots from before that. The rule is about the real bots as the game builds them, so after merging main the real-bot test is played again, once per depth, with the bots now in the game. The tests of the bare strategies do not use those bots and stay as they are.

| Depth | Deals | Size | What it decides |
|---|---|---|---|
| 10 bb | from 1,236,000,000 | 1,120 tables, 56,000 pairs | a loss of more than 2 standard errors: does not ship |
| 40 bb | from 1,238,000,000 | the same | the same, if it is still in after the larger run above. If it failed there it does not ship, and this is only reported |
| 20 bb | from 1,237,000,000 | the same | reported only. 20 bb has failed and is not brought back by a second try; the number is for sunwoo's decision |

Also 40 sample deals in both seatings from 1,243,000,000 (10 bb) and 1,245,000,000 (40 bb), and the count over 8,000 more deals from 1,000 and 6,000 above those.

**10 bb: +3.19 ± 0.98** (+3.3 standard errors, lower bound +1.58). Passes, still ships. By character (160 tables each): Marlowe −0.4 ± 2.5, Vera +2.2 ± 2.9, Rex −0.2 ± 2.6, Iris +10.8 ± 2.7, Dorothy −0.3 ± 2.0, Bunny +3.6 ± 2.5, Ambrose +6.6 ± 2.6. Folds with at least 80% equity: 91 new, 93 today, of about 331,000 decisions each.

One of the three processes of this run died at the start without playing a table, so the first sum held only 747 tables (+1.74 ± 1.21). Its third of the tables, fixed by number beforehand, was then played; the line above is all 1,120. Three finished tables were replayed and came out identical.

Reading at 10 bb: 40 sample deals in both seatings, nothing absurd from the new set. The count over 8,000 more deals in both seatings:

| Of about 47,000 decisions each | New | Today |
|---|---|---|
| River calls with at most 15% equity against a random hand | 16 | 17 |
| River calls with at most 25% | 47 | 61 |
| Calls of 3 bb or more with at most 40% | 527 | 536 |
| Postflop folds with at least 80% | 17 | 6 |
| Postflop folds with at least 90% | 0 | 0 |
| Preflop folds with at least 62% | 6 | 11 |
| All-ins with at most 35% | 375 | 450 |

The 17 strong folds were read one by one: one-pair hands, most with a weak kicker or an overcard on the board, none above 87%. Tighter play, not absurd. In the larger run the two sets are level on this (91 and 93).

**20 bb (reported only): −3.49 ± 1.65** (−2.1 standard errors, lower bound −6.20). The same loss as with the old bots, so 20 bb stays failed. By character (160 tables each): Marlowe −3.3 ± 3.7, Vera −0.7 ± 4.5, Rex −13.9 ± 6.3, Iris −10.8 ± 5.0, Dorothy −5.1 ± 2.2, Bunny −0.7 ± 3.0, Ambrose +10.0 ± 4.5. Folds with at least 80% equity: 255 new, 188 today, of about 349,000 decisions each. All-ins: 14,094 new, 18,852 today.

**40 bb (reported only, it had failed the larger run): −3.21 ± 2.82** (−1.1 standard errors, lower bound −7.84). With the new bet sizes the loss is smaller and no longer clear. The verdict stays as the rule says. By character: Marlowe −1.0 ± 5.7, Vera −0.5 ± 8.1, Rex −1.5 ± 11.9, Iris −18.1 ± 9.4, Dorothy −4.0 ± 3.0, Bunny −5.5 ± 3.8, Ambrose +8.1 ± 6.3. Folds with at least 80% equity: 241 new, 171 today, of about 343,500 decisions each. All-ins: 11,574 new, 17,340 today.

Reading at 40 bb: 40 sample deals in both seatings. Both sets limp, fold good hands and shove 39 bb into a pot of 2; one new-set hand limped tens and folded them to a small raise. Nothing absurd from the new set alone. The count over 8,000 more deals in both seatings:

| Of about 48,500 decisions each | New | Today |
|---|---|---|
| River calls with at most 15% equity against a random hand | 11 | 7 |
| River calls with at most 25% | 46 | 40 |
| Calls of 3 bb or more with at most 40% | 252 | 256 |
| Postflop folds with at least 80% | 42 | 37 |
| Postflop folds with at least 90% | 3 | 3 |
| Preflop folds with at least 62% | 28 | 27 |
| All-ins | 1,354 | 2,310 |
| All-ins with at most 35% | 19 | 33 |

## Limits

- These are measured results on the repo's own matches, not a distance from equilibrium.
- In the bare-strategy tests, a first-in all-in away from the trained depth can fall outside the strategy's range; both sides then use the same simple bot. That dilutes the rows at other depths, 7 and 15 bb most.
- The real-bot test starts every hand from a fixed stack of 100 or 200 chips (10 or 20 bb), while tilt is scaled to 1,000 chips. Bots tilt less there than in a game with bigger chip counts.
- One finished training run per depth. Other training seeds were not tried here.
- `scripts/baseline-bot/` and `npm run benchmark:table` read the shipped files, so the heads-up part of that yardstick moves with them. `rsi/baselines/oracle-baseline.json` still describes the old 10 bb file; it is frozen and was left alone.

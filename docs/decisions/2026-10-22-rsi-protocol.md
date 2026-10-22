# RSI protocol for the GTO layer (0e)

Status: **Section 2 (Phase 1) ACCEPTED by sunwoo on 2026-10-22 and locked.** The numbers in section 2 are not changed after seeing results; a change needs a new record. **Section 3 (Phase 2+) stays PROPOSED**; it gets re-locked in a new record after Phase 1. Nothing in `rsi/` had been run as an experiment before this acceptance.

Implementation notes added at lock time: the scorer reads these constants from `rsi/harness/phase1.ts`, a frozen file changed only by a human commit. The held-out game lives under `rsi/heldout/` and proposers are told not to read it; this is an honour rule, the guard does not stop reading. Proposers may run the scorer in `select` mode (selection seeds) only; held-out and fresh re-test seeds are run by the main thread.

Plan: `plans/rsi-solver.md`. Measurements behind these numbers: `rsi/notes/timing.md`, `rsi/baselines/oracle-baseline.json`.

## 1. What was measured

- Per-pair standard deviation of a duplicate head-to-head: about 463 bb/100 (two identical blueprints, 100 and 300 pairs; unverified for two different strategies). About 0.08 s per pair for the three matchups of `compare-blueprints`.
- Pairs needed for 2 standard errors: 5 bb/100 needs about 34,000; 10 bb/100 needs about 8,600.
- Oracle baseline (exact exploitability, chips per hand) for the current sampled trainer on Leduc: 2.2 / 0.83 / 0.37 at 100 / 1k / 5k iterations (plus on, mean of 5 seeds). Full CFR+ with linear averaging reaches 0.0039 at 5k, about 100 times lower, though iteration counts are not comparable between trainers.
- `src/gto/mccfr.ts` now takes an optional update rule; the default is bit-identical to before (golden files for Kuhn and Leduc, plus on and off).

## 2. Phase 1 (toy games), locked on acceptance

Question: can an agent-proposed change to the sampled-CFR update rule lower exact exploitability on small games, and does it hold on a game it never trained on?

- **Champion at start:** `trainMccfr` default with `plus: true`.
- **Cells:** Kuhn at 100 / 1k / 10k iterations and Leduc at 100 / 1k / 5k iterations (6 cells), exploitability from `src/gto/exploitability.ts`. A held-out game (unit 1a) is scored the same way at three budgets and is never shown to proposers.
- **Seeds:** 10 per cell, the same seeds for candidate and champion (paired). Proposing seeds, selection seeds and re-test seeds come from disjoint blocks (`rsi/harness/panel.ts`). Proposers see selection results only.
- **Promote a candidate if all hold:**
  1. geometric mean over the 6 cells of (candidate mean / champion mean) is at most 0.90;
  2. no cell is worse than 1.10 times the champion;
  3. at least 5 of 6 cells are better;
  4. held-out game: geometric mean ratio at most 1.00;
  5. unit tests, lint and the frozen-path guard pass, and the default rule is still bit-identical.
- **Winner's curse control:** the round's best candidate is re-run on 10 fresh seeds and must still have a geometric mean ratio of at most 0.93. Only the fresh numbers are recorded as its result.
- **Per round:** 4 proposers, 1 file each in `src/gto/variants/`. At most 5 rounds. Stop after two rounds with no promotion. A promoted champion becomes the next round's reference. Every candidate, including rejects, is written to `rsi/ledger.jsonl`.
- **Simplicity rule:** between two passing candidates within 3% of each other, keep the one with fewer lines.
- **Seeds for proposers:** the first-round brief names linear iteration weighting (as `cfr.ts` has), DCFR-style discounting, delayed averaging, and the unweighted average at `mccfr.ts:135` as starting points. Proposers may try others.
- **Drift check:** after each promotion, rerun the original default on the same seeds and confirm the baseline file is reproduced.
- **What a result means:** a pass says the rule is better on Kuhn, Leduc and one held-out toy game. It says nothing about hold'em. Reporting must say so.
- **Cost:** the whole oracle took about 26 s, so a round costs minutes.

## 3. Phases 2 to 4 (hold'em), provisional

Proposed starting values, to be re-confirmed after Phase 1:

| Item | Value | Basis |
|---|---|---|
| Minimum gain to promote | 10 bb/100 | 5 bb/100 would need about 34,000 pairs per candidate |
| Pairs per candidate at the head-to-head rung | 12,000, split across the search panel | with SD 463, standard error about 4.2 bb/100 |
| Promotion test | mean at least 10 bb/100 and lower bound above 0 at one-sided alpha 0.0125 (Holm over 4 candidates) | 4 candidates per round |
| Re-test of round winner | 12,000 fresh pairs, lower bound above 0 at one-sided 0.05 | winner's curse |
| Early rejection | after 3,000 and 6,000 pairs, drop a candidate whose upper bound is below 0 | saves compute, only rejects |
| Oracle veto | worse than champion by more than two standard errors on any Kuhn / Leduc cell, or push/fold agreement drops by more than 0.02 | noise-free |
| Rounds | at most 5 | |
| Search panel | previous champion, the original committed blueprint, `HeuristicBot`, `PsychBot` AVERAGE_HUMAN | |
| Held-out panel | `PsychBot` PRO plus 3 generated hard profiles | reported, never selects |
| Vault panel | remaining cast, evaluated once at the very end | |

Cost: roughly 16 minutes per candidate by the 0.08 s per pair figure, so about an hour per round of four. A texture-blueprint comparison cannot run today because no texture blueprint file exists.

## 4. Rules that always apply

- Proposers are Claude subagents only, in worktrees. Edit access: `src/gto/variants/**`, config files for T2, and for T4 `src/gto/holdem/buckets.ts` and `abstract-holdem.ts`. They cannot touch the frozen set in `rsi/harness/frozen-paths.json`.
- Harness, thresholds and this record change only by a human commit.
- Nothing ships to the app from the loop. A new JSON file is a separate PR after `npm test` and `npm run lint`.
- Results are recorded as measured, including "no gain".

## 5. Not decided here

- Whether to extend the guard's frozen list to `rsi/oracle/**`, `scripts/rsi-oracle.ts`, `rsi/baselines/**` and `scripts/compare-blueprints.ts` (my recommendation: yes, the reviewer was asked to confirm what is missing).
- Phase 2 and later start only after a new accepted record.

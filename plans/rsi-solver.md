# RSI experiment on the GTO layer (draft for approval, 2026-10-22)

"RSI" here means a recursive self-improvement loop: an agent proposes a change to the solver layer, a **frozen** harness scores it, only verified gains are kept, and the next round starts from the kept result. Nothing ships to the app until sunwoo says so. Invariants from AGENTS.md hold: training is offline, output is static JSON, no solving in the browser, one bot kind.

Sources are the four research reports of this session (repo map, solver techniques, RSI designs, test games). Items marked **[unverified]** came from a secondary source or memory. Vault brief (wiki-consult) applied: pre-register thresholds, paired scoring, Wilson/CI intervals, use more evaluation samples rather than more iterations, bucket blueprints cannot show blocker play.

## 1. What is measured today, and why that decides the design

Verified in the repo (explorer report; I re-read `mccfr.ts` and `compare-blueprints.ts` myself):

- Heads-up abstracted hold'em: sampled CFR+ (`src/gto/mccfr.ts`), 8 buckets per street, bet sizes half pot / pot / all-in, raise cap 3, depths 10/20/40/75. 200k iterations takes about 255 s, 1M texture about 950 s.
- **No exploitability number exists for abstracted hold'em** (`abstract-holdem.ts:35-37`). Exact exploitability works only for Kuhn and Leduc (`exploitability.ts`). Multiway preflop has a sampled best-response bound (`bestResponseGain`) with large estimator noise.
- The only hold'em scorer is duplicate head-to-head bb/100 (`scripts/compare-blueprints.ts`, `benchmark-pro.ts`). Measured noise is about ±8 to 11 bb/100 at 2,000 pairs. At that noise, detecting a 5 bb/100 gain with 2 standard errors needs on the order of 25,000 pairs (arithmetic from 1/sqrt(n); run time per pair not yet measured).
- `mccfr.ts:135` adds the plain strategy to the average each iteration with **no iteration weight**; the other trainers use linear weighting (`cfr.ts:49`, `preflop-multiway.ts:334`). Whether that is deliberate is unknown. It is a candidate, not a proven bug.

**Consequence:** a loop that only looks at hold'em head-to-head will mostly select on noise. So the harness is a ladder: noise-free oracles first (small games, push/fold), cheap proxies second, expensive head-to-head last and only for survivors.

## 2. Candidate approaches (what I found, grouped)

A. Evolve the learner (the update rule)
1. **LLM-evolved CFR update rule**, fitness = exact exploitability on small games, held-out game to test. Precedent: DeepMind, arXiv 2602.16928 (2026), found VAD-CFR this way; it overfit its training games until distilled to a minimal core. Only competitive with DCFR on some games.
2. **Numeric search over trainer settings** (CMA-ES / Bayesian optimisation): discounting alpha/beta/gamma, averaging weight, iteration split. The safe baseline that any LLM idea must beat.
3. Meta-learned regret minimiser (Learning Not to Regret, AAAI 2024). Needs a distribution of games and meta-training. Deferred.
4. Faster-convergence variants to try as seeds: Linear CFR, DCFR, predictive/optimistic CFR+, regret-based pruning. Predictive gains mostly vanish under sampling **[unverified]**.

B. Evolve the abstraction
5. **Bet-size search / sliding windows** (Hawkin et al. AAAI 2011-12): move or add one size where the solver loses most.
6. **Potential-aware (EMD) bucketing** on future-equity histograms instead of the scalar E[HS^2]; captures draws.
7. **Non-uniform bucket allocation** per street and per depth (more buckets where value is at stake).
8. **History abstraction search** (`summarise` keeps raise count and first actor only).
9. **Loss-driven refinement**: use the exploiter (C10) to find where resolution is missing, add it only there.

C. Evolve through opponents and data
10. **Exploiter league** (AlphaStar-style): a short-lived best-response bot trained against the current blueprint; its profitable lines become targets for a retrain or an override. Cheap robustness signal.
11. **Checkpoint pool as evaluation field** with a Nash mix over the payoff matrix, so "beats the last checkpoint" cannot drift into a cycle.
12. **Hard-spot teacher to override table**: solve river and turn spots offline with fine buckets, ship answers as targeted overrides (no runtime solving). My own synthesis **[unverified]**; overlaps `docs/cfr-distillation-plan.md`.
13. **DAgger-style distillation** from that plan, scored by exploiter probe not average loss.

D. Evolve the tests
14. **Opponent generator** (PAIRED/POET idea): `scripts/personality-lab.ts` already draws wide-range PsychBot parameters; pick the profiles the current blueprint loses to most, regenerate every round.
15. **Exact anchors:** blueprint-10 at 10bb against the exact push/fold solver (`pushfold-solver.ts`); Kuhn/Leduc exploitability as a veto.

E. Meta level
16. **Archive of near-misses** (Darwin Gödel Machine style) instead of a single champion.
17. **Improver improves the proposer** (STOP): evolve the proposer's own prompt. Both STOP and DGM saw agents touching their own harness. Deferred until one level works.

Not chosen, with the reason: runtime subgame solving (breaks "nothing solves in the browser"); Deep CFR / ReBeL / value nets (needs a Python/GPU pipeline, large); full PSRO/PBT (needs many parallel workers); AIVAT (needs a trustworthy value heuristic fixed in advance; revisit after the ladder works). Open sources conflict on Leduc infoset counts (288 vs 936); use this repo's own game definition.

## 3. Chosen design: four tracks on one frozen harness

| Track | What changes | Fitness | Why |
|---|---|---|---|
| T1 toy RSI | a CFR update rule (plugin file) | exact exploitability on Kuhn + Leduc, then a held-out third game | noise-free; tests the loop itself cheaply |
| T2 knob search | numeric trainer/abstraction settings | ladder below | the baseline every LLM idea must beat |
| T3 exploiter loop | none (it generates evidence) then targeted retrain | exploiter profit vs blueprint | direct robustness signal |
| T4 structural edits on hold'em | trainer variant file, bucketing, bet sizes | ladder below | the real RSI question |

Roles: proposer = Claude worker subagents in their own worktrees (no non-Claude model). Judge = the harness, not an agent. A human (sunwoo) owns the harness, thresholds and anything that ships.

### Editable vs frozen surface
- **Editable (one surface per track):** `src/gto/variants/*.ts` (new plugin dir), a `rsi/config/*.json` knob file, `src/gto/holdem/buckets.ts` and `abstract-holdem.ts` for T4 only.
- **Frozen (proposers may not edit):** `rsi/harness/**` (scorers, panel, seeds, thresholds, ledger writer), `src/gto/exploitability.ts`, `src/gto/kuhn.ts`, `leduc.ts`, `pushfold-solver.ts`, the engine, `tests/**` except new tests for the variant.
- Enforced by `scripts/rsi-guard.ts`: hashes the frozen paths against the pinned main commit and fails any candidate that changes them. Harness changes are human-only commits.

### Scoring ladder (cheap to expensive; a candidate stops at the first failed rung)
1. **Gate:** `bash scripts/check.sh --fast`, determinism with a fixed seed, legal-action coverage on a replay, frozen-path guard.
2. **Oracle rung (noise-free):** exact exploitability on Kuhn and Leduc at fixed iteration budgets, compared with the champion and with CFR+/DCFR/Linear seeds; plus agreement with exact push/fold at 10bb. A candidate that worsens an oracle is vetoed whatever hold'em says.
3. **Proxy rung:** exploiter profit against the candidate blueprint (T3), fixed budget.
4. **Head-to-head rung (survivors only):** duplicate pairs vs a frozen **search panel** (previous champion, original committed blueprint, `HeuristicBot`, `PsychBot` AVERAGE_HUMAN). Sequential stop: stop early on a clear loser, up to a cap.
5. **Held-out report:** a second panel (`PsychBot` PRO and generated hard profiles from D14) never used for selection; reported only at round end. A **vault** panel is evaluated once at the end of the whole experiment.

### Promotion rule (pre-registered; numbers filled in step 0 and then locked)
Promote a candidate only if, on fresh seeds not used for proposing: lower bound of the paired-difference CI (Holm-corrected over the round's candidates) is above the minimum margin **and** no oracle rung worsened beyond its noise-free tolerance **and** the held-out panel does not regress. The round's winner is re-tested once on new seeds and only that fresh number is recorded. Every trial including rejects goes into the append-only ledger `rsi/ledger.jsonl`. Every few rounds the champion is re-run against the original baseline to catch drift or cycles.

## 4. Graph (nodes; models; edges mean an artifact passes)

Caps: at most 6 agents per batch; 3 attempts per unit; a failure goes back alone with its reason. Edit nodes run in worktrees. Each node ends with `bash scripts/check.sh --fast`.

Phase 0, harness and protocol (human approval gate after 0d)
- 0a (haiku, read-only): measure wall time per duplicate pair for `compare-blueprints` and `benchmark-pro`, and per-hand std dev. Output `rsi/notes/timing.md`. This sets sample sizes.
- 0b (sonnet, edit): `rsi/harness/` skeleton: ledger writer, panel definition, seeds, `rsi-guard.ts`, Wilson / paired-CI / Holm utilities with unit tests (known-answer cases).
- 0c (sonnet, edit; edge 0b): variant plugin interface so `trainMccfr` can take an update-rule plugin without changing default behaviour; **characterization test** that the default path is bit-identical to today (same strategy map for fixed seed).
- 0d (sonnet, edit; edge 0b,0c): oracle rung: Kuhn/Leduc exploitability at fixed budgets with seed curves for CFR+, Linear, DCFR written to `rsi/baselines/`; validate the evaluator against the exact solutions already tested in `tests/gto/`; push/fold agreement scorer for blueprint-10.
- 0e (me + sunwoo): write `docs/decisions/2026-10-22-rsi-protocol.md` with the numbers: minimum margin, pairs per rung, caps, panels, round budget. **No Phase 1+ run before this is committed.**

Phase 1, T1 toy RSI (needs only 0b-0e)
- 1a (sonnet, edit): a third small game as `Game<State>` for the held-out role (small Liar's Dice or Goofspiel variant) with an exact best response; test against a hand-checked case.
- 1b (sonnet x4 in parallel, worktrees): each proposes one update-rule variant file from the seeds (start: Linear averaging, DCFR, a discount-by-volatility idea, a warm-start schedule that delays averaging). Round 1 includes the `mccfr.ts:135` question explicitly.
- 1c (harness): score, apply promotion rule, record. Up to 5 rounds. Keep the simplest surviving core (DeepMind found complex rules overfit).
- 1d (reviewer): fresh review of the winner and the ledger for harness leaks.
Gate: ledger complete; champion beats the seeds on held-out game, or the result "no gain" is recorded as a result.

Phase 2, T2 knob search on hold'em (edge 0a,0d)
- 2a (sonnet, edit): knob file schema over `HoldemOptions` and trainer constants; training wrapper with fixed time budget per candidate (about 255 s at 200k).
- 2b: CMA-ES or random search with sequential halving over about 10-20 knobs; scored on the ladder. Output the best config and its measured gain with fresh-seed re-test.
- 2c: ablation of which knob mattered. Baseline for T4.

Phase 3, T3 exploiter loop (edge 0a)
- 3a (sonnet, edit): best-response trainer vs a blueprint inside the abstract game (sampled, like `bestResponseGain`), reporting profit with intervals; validate on Leduc against exact best response.
- 3b: apply to the current blueprints; list the three most profitable lines per street; no changes to bots.

Phase 4, T4 structural edits (edge 2c, 3a, 1d)
- 4a: proposals from the bank in section 2 B5-B9 and C12, 4 per round, each in its own worktree on the editable surface only.
- 4b: ladder; promotion rule; archive of near-misses.
- 4c (reviewer) every round; champion re-checked against baseline.
- Stop: 5 rounds, or two consecutive rounds with no promotion.

Phase 5, decision (human): which result, if any, ships as a new JSON file. Shipping is a separate PR with `npm test` and `npm run lint`; the size of a new file is checked against the app budget.

## 5. Risks and mitigations

- **Selection on noise** (best-of-N bias): Holm over the round, fresh-seed re-test, sequential stopping, ledger counts all trials.
- **Proposer touches the harness** (seen in DGM/STOP): frozen-path hash guard, harness commits human-only.
- **Overfit to the panel**: search panel vs held-out vs vault; regenerate hard opponents each round.
- **Oracle gains that do not transfer** (small games to hold'em): oracle is a veto and a seed filter, not the objective for T4.
- **Chaotic runs**: any tiny change diverges a session (combined-bot.md); duplicate scoring and more pairs, not more iterations.
- **Abstraction blind spots**: bucketed blueprints cannot show blockers; an improvement on blocker play will not appear in this score.
- **Compute**: a hold'em candidate costs minutes to train plus the head-to-head; the ladder rejects most before that. Memory: one earlier attempt hit about 7.5 GB; keep T4 candidates at the 200k bucketed size.
- **Nontransitive drift**: periodic champion vs original baseline.

## 6. Open points for sunwoo

1. Start with Phase 0 + Phase 1 (toy games, a day or two, no hold'em risk) and decide on Phase 2+ after seeing whether the loop finds anything? (My recommendation.)
2. Minimum useful gain on hold'em head-to-head: with the noise above, only gains of roughly 10 bb/100 or more are detectable at an affordable sample. Is that the bar, or do you want a lower one at a larger sample budget?
3. May proposers be Claude subagents running unattended overnight in worktrees, with you reviewing the ledger in the morning?

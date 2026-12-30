# 0a: timing and noise (measured 2026-10-22 by a Haiku explorer; I wrote this file from its report)

Runs: `compare-blueprints`, blueprint-20 against blueprint-20 (identical arms, so this is noise only; no texture file exists, and 20 vs 40 throws because the stacks differ).

| pairs | head-to-head error (bb/100) | implied per-pair SD (error x sqrt(pairs)) | wall, all 3 matchups |
|---|---|---|---|
| 100 | 45.4 | 454 | 28 s |
| 300 | 27.3 | 473 | 25 s |

Pooled per-pair SD is about 463 bb/100. About 0.08 s per pair across all three matchups.

Pairs for 2 standard errors, n = (2 x 463 / D)^2:
- D = 5 bb/100: about 34,000 pairs (about 47 min for all three matchups; the head-to-head arm alone is probably a third of that, unverified).
- D = 10 bb/100: about 8,600 pairs (about 12 min all matchups).

The plan's "about 25,000 pairs for 5 bb/100" was low; use 34,000.

## Caveats (unverified)
- The SD comes from identical arms. Two different strategies may differ in variance.
- The per-matchup wall time split was not measured.
- docs/cfr-distillation-plan.md:151 reports +1.7 +/- 11.0 for texture vs bucket; its pair count is unverified, but it is consistent with SD near 460 at about 2,000 pairs.

## Corrections to premises
- The heads-up trainer takes its stack from argv (`scripts/train-blueprint.ts:43`, default `DEFAULT_HOLDEM.stack = 20` at `abstract-holdem.ts:80`). The shipped heads-up set is 10/20/40/75 (`docs/PROGRESS.md:300`), which matches `benchmark-pro.ts:91`, `calibrate-reads.ts:119` and `personality-lab.ts:33`. The 8/20/40/100 list belongs to the multiway preflop trainer (`train-preflop-multiway.ts:23`). So there is no depth mismatch.
- blueprint-75 header is `{stack:75, buckets:8, betCap:3}`, 400,000 iterations, the same as 10, 20 and 40. The header does not record the card abstraction, and the exact build command is not stored (fixed seed 20260919 at `train-blueprint.ts:56`). Same trainer settings is likely but unverified.
- Files in `src/gto/holdem`: blueprint-10 (524 KB), -20 (900 KB), -40 (1.46 MB), -75 (2.16 MB). No texture or 100bb heads-up files exist.

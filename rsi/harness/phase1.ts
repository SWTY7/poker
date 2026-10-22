/**
 * Phase 1 constants, copied exactly from docs/decisions/2026-10-22-rsi-protocol.md section 2
 * (accepted and locked). Frozen: changed only by a human commit and a new record.
 */

export const PHASE1 = {
  /** Toy cells: game name and iteration budget. */
  cells: [
    { game: 'kuhn', budget: 100 },
    { game: 'kuhn', budget: 1000 },
    { game: 'kuhn', budget: 10000 },
    { game: 'leduc', budget: 100 },
    { game: 'leduc', budget: 1000 },
    { game: 'leduc', budget: 5000 },
  ],
  /** Held-out game (rsi/heldout/liars-dice.ts), scored at three budgets. */
  heldoutCells: [
    { game: 'liars-dice', budget: 200 },
    { game: 'liars-dice', budget: 2000 },
    { game: 'liars-dice', budget: 20000 },
  ],
  seedsPerCell: 10,
  /** 1. geometric mean of candidate/champion over the 6 cells. */
  geoMeanMax: 0.9,
  /** 2. no cell worse than this ratio. */
  cellWorstMax: 1.1,
  /** 3. at least this many of the 6 cells better (ratio < 1). */
  cellsBetterMin: 5,
  /** 4. held-out game geometric mean ratio. */
  heldoutGeoMeanMax: 1.0,
  /** Winner's curse control: fresh seeds, geometric mean ratio. */
  retestGeoMeanMax: 0.93,
  /** Between two passing candidates within this fraction, keep the shorter. */
  simplicityTolerance: 0.03,
  candidatesPerRound: 4,
  maxRounds: 5,
  stopAfterNoPromotionRounds: 2,
} as const

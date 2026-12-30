import { CLASS_COUNT, classComboCount, classLabel } from '../../src/math/combos'
import { decodeBlueprint, type BlueprintFile } from '../../src/gto/holdem/blueprint'
import { solvePushFold } from '../../src/gto/holdem/pushfold-solver'

/**
 * Agreement of a heads-up blueprint with the exact push/fold solution.
 *
 * Mapping. The blueprint's first decision (small blind, key `0|<class>|`) has
 * actions f, c, h, p, a = fold, limp, raise to 2bb, raise to 3bb (pot-size), all-in.
 * Push/fold only has fold or shove. We therefore compare the exact shove
 * probability with the blueprint's:
 *   - "allin": P(a). Strict reading; limps and small raises count as non-shove.
 *   - "aggressive": P(h)+P(p)+P(a). Lenient reading: any raise counts as the
 *     aggressive line.
 * The games differ (the blueprint may limp or min-raise, and plays postflop),
 * so disagreement is expected even from a perfect blueprint; the score is a
 * drift detector, not a correctness proof.
 */

export interface Agreement {
  /** Mean over the 169 classes of |P_blueprint(shove) - P_exact(shove)|. */
  meanAbsDiff: number
  /** Same, weighted by how often each class is dealt. */
  meanAbsDiffWeighted: number
  /** Share of classes where both sides put more than 0.5 on shoving, or both do not. */
  dominantAgree: number
}

export interface PushFoldScore {
  stack: number
  hands: number
  allin: Agreement
  aggressive: Agreement
}

function agreement(blueprint: number[], exact: number[], weights: number[]): Agreement {
  let abs = 0
  let weighted = 0
  let agree = 0
  for (let c = 0; c < CLASS_COUNT; c++) {
    const d = Math.abs(blueprint[c] - exact[c])
    abs += d
    weighted += d * weights[c]
    if (blueprint[c] > 0.5 === exact[c] > 0.5) agree++
  }
  return { meanAbsDiff: abs / CLASS_COUNT, meanAbsDiffWeighted: weighted, dominantAgree: agree / CLASS_COUNT }
}

export function pushFoldScore(file: BlueprintFile): PushFoldScore {
  const stack = file.options.stack
  const strategy = decodeBlueprint(file)
  const exact = solvePushFold(stack).shove
  const weights = Array.from({ length: CLASS_COUNT }, (_, c) => classComboCount(c) / 1326)
  const allin = new Array<number>(CLASS_COUNT).fill(0)
  const aggressive = new Array<number>(CLASS_COUNT).fill(0)
  for (let c = 0; c < CLASS_COUNT; c++) {
    const row = strategy.get(`0|${c}|`)
    if (!row || row.length !== 5) throw new Error(`No 5-action opening row for class ${c} (${classLabel(c)})`)
    allin[c] = row[4]
    aggressive[c] = row[2] + row[3] + row[4]
  }
  return {
    stack,
    hands: CLASS_COUNT,
    allin: agreement(allin, exact, weights),
    aggressive: agreement(aggressive, exact, weights),
  }
}

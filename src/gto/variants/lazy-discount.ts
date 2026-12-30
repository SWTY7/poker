import type { MccfrNode, UpdateRule } from './types'

/**
 * Lazy, equivalent form of candidates/b-discount.ts.
 *
 * The eager rule floors regrets at zero, then at the end of every iteration s
 * multiplies strategySum by (s/(s+1))^1.5 and regretSum by s^3/(s^3+1) over
 * every node. This version stores, per node, the last iteration whose
 * end-of-iteration discount has been applied, and catches up only when a hook
 * touches the node (and once more in finish).
 *
 * The strategy sampled before a hook runs is computed from regrets that still
 * carry the pending scale; regret matching divides by the positive sum, so a
 * common positive factor cancels.
 *
 * `visits` counts opponent-pass accumulations per node. For the default rule
 * that count equals the node's weight; under discounting the weight is far
 * smaller, so callers that filter by evidence use this instead.
 */
const GAMMA = 1.5

export function createLazyDiscountRule(): UpdateRule & { visits: Map<MccfrNode, number> } {
  const applied = new Map<MccfrNode, number>()
  const visits = new Map<MccfrNode, number>()
  // logPos[m] = sum_{s=1..m} ln(s^3/(s^3+1)); logPos[0] = 0
  const logPos: number[] = [0]

  function logPosAt(m: number): number {
    for (let s = logPos.length; s <= m; s++) {
      logPos.push(logPos[s - 1] + Math.log((s ** 3) / (s ** 3 + 1)))
    }
    return logPos[m]
  }

  /** Apply the discounts of iterations a+1..m to the node. */
  function catchUp(node: MccfrNode, m: number): void {
    const a = applied.get(node) ?? 0
    if (m > a) {
      const avg = ((a + 1) / (m + 1)) ** GAMMA
      const pos = Math.exp(logPosAt(m) - logPosAt(a))
      for (let i = 0; i < node.strategySum.length; i++) {
        node.strategySum[i] *= avg
        node.regretSum[i] *= pos
      }
      applied.set(node, m)
    } else if (!applied.has(node)) {
      applied.set(node, m)
    }
  }

  return {
    visits,
    applyRegret(node, actionValues, value, t) {
      catchUp(node, t - 1)
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(0, node.regretSum[i] + actionValues[i] - value)
      }
    },
    accumulateAverage(node, strategy, t) {
      catchUp(node, t - 1)
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
      visits.set(node, (visits.get(node) ?? 0) + 1)
    },
    finish(nodes, iterations) {
      for (const node of nodes.values()) catchUp(node, iterations)
    },
  }
}

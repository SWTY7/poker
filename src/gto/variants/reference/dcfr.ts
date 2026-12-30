import type { UpdateRule } from '../types'
import { createDefaultRule } from '../default'

/**
 * Reference rule: Discounted CFR (Brown and Sandholm, 2019) with the paper's
 * recommended alpha = 1.5, beta = 0, gamma = 2, applied to sampled CFR.
 *
 * After iteration t, positive regrets are scaled by t^a / (t^a + 1), negative
 * regrets by t^b / (t^b + 1), and the running average-strategy sum by
 * (t / (t + 1))^g. Accumulation within an iteration is the default rule's.
 * Frozen: candidates are scored against this, so it must not move.
 */
export function createDcfrRule(alpha = 1.5, beta = 0, gamma = 2): UpdateRule {
  const base = createDefaultRule(false)
  return {
    applyRegret: base.applyRegret,
    accumulateAverage: base.accumulateAverage,
    afterIteration(nodes, t) {
      const pos = t ** alpha / (t ** alpha + 1)
      const neg = t ** beta / (t ** beta + 1)
      const avg = (t / (t + 1)) ** gamma
      for (const node of nodes.values()) {
        for (let i = 0; i < node.regretSum.length; i++) {
          node.regretSum[i] *= node.regretSum[i] > 0 ? pos : neg
          node.strategySum[i] *= avg
        }
      }
    },
  }
}

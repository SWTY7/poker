import type { UpdateRule } from '../types'
import { createDefaultRule } from '../default'

/**
 * Reference rule: linear averaging. Regrets accumulate as in the default
 * rule; the average strategy weights iteration t by t, so later (better)
 * iterates count for more. Frozen: candidates are scored against this.
 */
export function createLinearRule(plus = false): UpdateRule {
  const base = createDefaultRule(plus)
  return {
    applyRegret: base.applyRegret,
    accumulateAverage(node, strategy, iteration) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += iteration * strategy[i]
    },
  }
}

import type { UpdateRule } from './types'

/**
 * The original update rule: unweighted regret accumulation (floored at zero
 * when `plus`, as in CFR+), and unweighted strategy averaging. No reach
 * weighting, because the sampling already visits in proportion to reach.
 */
export function createDefaultRule(plus = false): UpdateRule {
  return {
    applyRegret(node, actionValues, value) {
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] += actionValues[i] - value
        if (plus && node.regretSum[i] < 0) node.regretSum[i] = 0
      }
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
  }
}

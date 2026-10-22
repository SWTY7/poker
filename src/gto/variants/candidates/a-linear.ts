import type { UpdateRule } from '../types'

export default function create(): UpdateRule {
  return {
    applyRegret(node, actionValues, value) {
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(0, node.regretSum[i] + actionValues[i] - value)
      }
    },
    accumulateAverage(node, strategy, t) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += t * strategy[i]
    },
  }
}

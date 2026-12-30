import type { UpdateRule } from '../types'

// DCFR-style negative discount plus scheduled averaging exponent.
const G_MAX = 2
const HALF = 300
const BETA = 1

export default function create(): UpdateRule {
  return {
    applyRegret(node, actionValues, value) {
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] += actionValues[i] - value
      }
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const gamma = 1.5
      const avg = (t / (t + 1)) ** gamma
      const pos = t ** 3 / (t ** 3 + 1)
      const beta = 0.05 + 0.75 * (t * t) / (t * t + 2500 * 2500)
      const neg = t ** beta / (t ** beta + 1)
      for (const node of nodes.values()) {
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          node.regretSum[i] *= node.regretSum[i] > 0 ? pos : neg
        }
      }
    },
  }
}

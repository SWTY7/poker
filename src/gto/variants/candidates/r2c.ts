import type { UpdateRule } from '../types'

export default function create(): UpdateRule {
  return {
    applyRegret(node, actionValues, value) {
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(0, node.regretSum[i] + actionValues[i] - value)
      }
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** 1.5
      const pos = t ** 1.5 / (t ** 1.5 + 1)
      for (const node of nodes.values()) {
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          node.regretSum[i] *= pos
        }
      }
    },
  }
}

import type { UpdateRule } from '../types'

const GAMMA = 1.5
const FLOOR = 0.01

export default function create(): UpdateRule {
  return {
    applyRegret(node, actionValues, value) {
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(FLOOR, node.regretSum[i] + actionValues[i] - value)
      }
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      for (const node of nodes.values()) {
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          node.regretSum[i] *= pos
        }
      }
    },
  }
}

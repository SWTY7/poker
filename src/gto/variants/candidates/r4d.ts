import type { UpdateRule } from '../types'

const GAMMA = 1.5

// Champion with asymmetric step: positive instantaneous regrets are scaled up
// (a larger step size on regret increases, as in greedy-weights style updates).
export default function create(): UpdateRule {
  return {
    applyRegret(node, actionValues, value, t) {
      const UP = 1 + 0.6 * (200 / (200 + t)) ** 2
      for (let i = 0; i < actionValues.length; i++) {
        const d = actionValues[i] - value
        node.regretSum[i] = Math.max(0, node.regretSum[i] + (d > 0 ? UP * d : d))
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

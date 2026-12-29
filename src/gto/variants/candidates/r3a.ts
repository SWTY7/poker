import type { MccfrNode, UpdateRule } from '../types'

const GAMMA = 1.5
const K = 1

export default function create(): UpdateRule {
  const scale = new WeakMap<MccfrNode, number>()
  return {
    applyRegret(node, actionValues, value) {
      let spread = 0
      for (let i = 0; i < actionValues.length; i++) {
        const d = actionValues[i] - value
        node.regretSum[i] = Math.max(0, node.regretSum[i] + d)
        spread = Math.max(spread, Math.abs(d))
      }
      const s = scale.get(node) ?? spread
      scale.set(node, 0.9 * s + 0.1 * spread)
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      for (const node of nodes.values()) {
        // Cap accumulated regret at K * (EMA regret scale) * sqrt(t).
        const cap = K * (scale.get(node) ?? 0) * Math.sqrt(t) + 1e-9
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          node.regretSum[i] = Math.min(node.regretSum[i] * pos, cap)
        }
      }
    },
  }
}

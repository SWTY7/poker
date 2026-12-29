import type { UpdateRule } from '../types'

const GAMMA = 1.5

// Weight each strategy contribution by how little the node's strategy moved
// since its last visit (stable => full weight). Same discounts as the champion.
export default function create(): UpdateRule {
  const last = new WeakMap<object, number[]>()
  return {
    applyRegret(node, actionValues, value) {
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(0, node.regretSum[i] + actionValues[i] - value)
      }
    },
    accumulateAverage(node, strategy) {
      const prev = last.get(node)
      let w = 1
      if (prev) {
        let d = 0
        for (let i = 0; i < strategy.length; i++) d += Math.abs(strategy[i] - prev[i])
        w = 1 / (1 + 10 * d)
      }
      last.set(node, strategy.slice())
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += w * strategy[i]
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

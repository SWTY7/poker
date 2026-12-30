import type { MccfrNode, UpdateRule } from '../types'

const GAMMA = 1.5

// v5: regret clock sqrt(n*t) per visit; average uses the champion's global clock.
export default function create(): UpdateRule {
  const regretVisits = new WeakMap<MccfrNode, number>()
  return {
    applyRegret(node, actionValues, value, t) {
      const n = (regretVisits.get(node) ?? 0) + 1
      regretVisits.set(node, n)
      const c = n ** 0.25 * t ** 0.75
      const pos = c * c / (c * c + 1)
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(0, node.regretSum[i] + actionValues[i] - value) * pos
      }
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      for (const node of nodes.values()) {
        for (let i = 0; i < node.strategySum.length; i++) node.strategySum[i] *= avg
      }
    },
  }
}

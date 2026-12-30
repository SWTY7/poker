import type { MccfrNode, UpdateRule } from '../types'

const GAMMA = 1.5

export default function create(): UpdateRule {
  const regretVisits = new WeakMap<MccfrNode, number>()
  const avgVisits = new WeakMap<MccfrNode, number>()
  return {
    applyRegret(node, actionValues, value) {
      const n = (regretVisits.get(node) ?? 0) + 1
      regretVisits.set(node, n)
      const pos = n * n / (n * n + 1)
      for (let i = 0; i < actionValues.length; i++) {
        node.regretSum[i] = Math.max(0, node.regretSum[i] + actionValues[i] - value) * pos
      }
    },
    accumulateAverage(node, strategy) {
      const n = (avgVisits.get(node) ?? 0) + 1
      avgVisits.set(node, n)
      const avg = ((n - 1) / n) ** GAMMA
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] = node.strategySum[i] * avg + strategy[i]
    },
  }
}

import type { MccfrNode, UpdateRule } from '../types'

// Squared positive regret matching (side table of real regrets) stacked with a
// rising negative-regret discount t^beta/(t^beta+1) instead of a zero floor.
const POWER = 2
const GAMMA = 1
const B0 = 0.0
const B1 = 0.75
const T0 = 1000

export default function create(): UpdateRule {
  const real = new Map<MccfrNode, number[]>()
  const publish = (node: MccfrNode, r: number[]) => {
    for (let i = 0; i < r.length; i++) node.regretSum[i] = r[i] > 0 ? r[i] ** POWER : 0
  }
  return {
    applyRegret(node, actionValues, value) {
      let r = real.get(node)
      if (!r) {
        r = actionValues.map(() => 0)
        real.set(node, r)
      }
      for (let i = 0; i < actionValues.length; i++) r[i] += actionValues[i] - value
      publish(node, r)
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      const beta = B0 + (B1 * t * t) / (t * t + T0 * T0)
      const neg = t ** beta / (t ** beta + 1)
      for (const node of nodes.values()) {
        const r = real.get(node)
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          if (r) r[i] *= r[i] > 0 ? pos : neg
        }
        if (r) publish(node, r)
      }
    },
  }
}

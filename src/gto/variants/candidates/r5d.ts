import type { MccfrNode, UpdateRule } from '../types'

// Champion's CFR+ floor and regret discount, but the strategy is regret-matched on
// the squared positive regret (kept in a side table; regretSum holds the squared
// form that regretMatch reads), and the average is linear (gamma 1).
const POWER = 2
const GAMMA = 1

export default function create(): UpdateRule {
  const real = new Map<MccfrNode, number[]>()
  const publish = (node: MccfrNode, r: number[]) => {
    for (let i = 0; i < r.length; i++) node.regretSum[i] = r[i] ** POWER
  }
  return {
    applyRegret(node, actionValues, value) {
      let r = real.get(node)
      if (!r) {
        r = actionValues.map(() => 0)
        real.set(node, r)
      }
      for (let i = 0; i < actionValues.length; i++) r[i] = Math.max(0, r[i] + actionValues[i] - value)
      publish(node, r)
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      for (const node of nodes.values()) {
        const r = real.get(node)
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          if (r) r[i] *= pos
        }
        if (r) publish(node, r)
      }
    },
  }
}

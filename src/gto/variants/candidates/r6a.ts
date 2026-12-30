import type { MccfrNode, UpdateRule } from '../types'

// r5d (regret matching on squared positive regret, true regret in a side map,
// linear averaging) stacked with r5a's fast-decaying boost on positive
// instantaneous regret.
const POWER = 2
const GAMMA = 1
const BOOST = 2
const T0 = 300

export default function create(): UpdateRule {
  const real = new Map<MccfrNode, number[]>()
  const publish = (node: MccfrNode, r: number[]) => {
    for (let i = 0; i < r.length; i++) node.regretSum[i] = r[i] ** POWER
  }
  return {
    applyRegret(node, actionValues, value, t) {
      let r = real.get(node)
      if (!r) {
        r = actionValues.map(() => 0)
        real.set(node, r)
      }
      const up = 1 + BOOST * (T0 / (T0 + t)) ** 3
      for (let i = 0; i < actionValues.length; i++) {
        const d = actionValues[i] - value
        r[i] = Math.max(0, r[i] + (d > 0 ? up * d : d))
      }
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

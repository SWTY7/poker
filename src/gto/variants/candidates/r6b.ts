import type { MccfrNode, UpdateRule } from '../types'

// r5d (squared-regret matching, linear average) with a per-node power ramp:
// p(n) = 1 + n / (n + K) from the node's own visit count n, so a fresh node
// matches on plain regret and sharpens only as it is visited.
const K = 150
const PMAX = 1
const GAMMA = 1

export default function create(): UpdateRule {
  const real = new Map<MccfrNode, number[]>()
  const visits = new Map<MccfrNode, number>()
  const publish = (node: MccfrNode, r: number[]) => {
    const n = visits.get(node) ?? 0
    const p = 1 + (PMAX * n) / (n + K)
    for (let i = 0; i < r.length; i++) node.regretSum[i] = r[i] ** p
  }
  return {
    applyRegret(node, actionValues, value) {
      let r = real.get(node)
      if (!r) {
        r = actionValues.map(() => 0)
        real.set(node, r)
      }
      visits.set(node, (visits.get(node) ?? 0) + 1)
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

import type { MccfrNode, UpdateRule } from '../types'

// Champion's floor and discounts; regret-matching link is a mild power (1.5)
// of the positive regret (side table), and increments are down-weighted by the
// node's recent strategy oscillation.
const POWER = 1.5
const GAMMA = 1.5
const K = 1
const BETA = 0.1

interface St { r: number[]; prev: number[]; osc: number; w: number }

export default function create(): UpdateRule {
  const st = new Map<MccfrNode, St>()
  const publish = (node: MccfrNode, r: number[]) => {
    for (let i = 0; i < r.length; i++) node.regretSum[i] = r[i] ** POWER
  }
  return {
    applyRegret(node, actionValues, value, _it, strategy) {
      let s = st.get(node)
      if (!s) {
        s = { r: actionValues.map(() => 0), prev: strategy.slice(), osc: 0, w: 1 }
        st.set(node, s)
      }
      let d = 0
      for (let i = 0; i < strategy.length; i++) d += Math.abs(strategy[i] - s.prev[i])
      s.osc += BETA * (d - s.osc)
      s.prev = strategy.slice()
      const w = 1 / (1 + K * s.osc)
      s.w = w
      for (let i = 0; i < actionValues.length; i++) {
        s.r[i] = Math.max(0, s.r[i] + w * (actionValues[i] - value))
      }
      publish(node, s.r)
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += (st.get(node)?.w ?? 1) * strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      for (const node of nodes.values()) {
        const s = st.get(node)
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          if (s) s.r[i] *= pos
        }
        if (s) publish(node, s.r)
      }
    },
  }
}

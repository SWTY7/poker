import type { MccfrNode, UpdateRule } from '../types'

const GAMMA = 1.5
const BETA = 0.3

export default function create(): UpdateRule {
  const ema = new WeakMap<MccfrNode, number[]>()
  return {
    applyRegret(node, actionValues, value) {
      let m = ema.get(node)
      if (!m) {
        m = actionValues.map(() => 0)
        ema.set(node, m)
      }
      for (let i = 0; i < actionValues.length; i++) {
        const raw = actionValues[i] - value
        m[i] = BETA * m[i] + (1 - BETA) * raw
        const inc = raw * (1 - BETA) + m[i] * BETA
        node.regretSum[i] = Math.max(0, node.regretSum[i] + inc)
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

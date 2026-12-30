import type { UpdateRule } from '../types'

const GAMMA = 1.5
const BOOST = 0.3
const BOOST_T = 200
const B0 = 0.05
const B1 = 0.75
const B_T = 2500

// Stack: decaying boost on positive instantaneous regret + rising negative discount.
export default function create(): UpdateRule {
  return {
    applyRegret(node, actionValues, value, t) {
      const UP = 1 + BOOST * (BOOST_T / (BOOST_T + t)) ** 2
      for (let i = 0; i < actionValues.length; i++) {
        const d = actionValues[i] - value
        node.regretSum[i] += d > 0 ? UP * d : d
      }
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      const beta = B0 + B1 * (t * t) / (t * t + B_T * B_T)
      const neg = t ** beta / (t ** beta + 1)
      for (const node of nodes.values()) {
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          node.regretSum[i] *= node.regretSum[i] > 0 ? pos : neg
        }
      }
    },
  }
}

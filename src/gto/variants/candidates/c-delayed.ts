import type { UpdateRule } from '../types'
import { createDefaultRule } from '../default'

export default function create(): UpdateRule {
  const base = createDefaultRule(true)
  return {
    applyRegret: base.applyRegret,
    accumulateAverage(node, strategy, t) {
      const w = t ** 1.25
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += w * strategy[i]
    },
  }
}

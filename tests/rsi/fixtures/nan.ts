import type { UpdateRule } from '../../../src/gto/variants/types'
import { createDefaultRule } from '../../../src/gto/variants/default'

/** Poisons the average strategy with NaN, so the output strategy is NaN. */
export default function create(): UpdateRule {
  const base = createDefaultRule(true)
  return {
    applyRegret: base.applyRegret,
    accumulateAverage(node) {
      for (let i = 0; i < node.strategySum.length; i++) node.strategySum[i] = Number.NaN
    },
  }
}

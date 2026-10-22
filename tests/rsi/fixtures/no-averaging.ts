import type { UpdateRule } from '../../../src/gto/variants/types'
import { createDefaultRule } from '../../../src/gto/variants/default'

/** Deliberately bad: never accumulates the average strategy, so every output is uniform. */
export default function create(): UpdateRule {
  const base = createDefaultRule(true)
  return { applyRegret: base.applyRegret, accumulateAverage() {} }
}

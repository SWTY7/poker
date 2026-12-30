import type { UpdateRule } from '../../../src/gto/variants/types'

export default function create(): UpdateRule {
  return {
    applyRegret() {
      throw new Error('boom')
    },
    accumulateAverage() {},
  }
}

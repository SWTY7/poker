import { describe, expect, it } from 'vitest'
import type { HoldemOptions } from '../../src/gto/holdem/abstract-holdem'
import { trainVectorCfr } from '../../src/gto/holdem/vector-cfr'
import { decodeSnapshot, encodeSnapshot, type VectorCfrSnapshot } from '../../src/gto/holdem/vector-cfr-checkpoint'

const SMALL: HoldemOptions = { stack: 4, buckets: 8, betCap: 3 }

describe('stopping and resuming a vector CFR+ run', () => {
  const taken: VectorCfrSnapshot[] = []
  const whole = trainVectorCfr(SMALL, {
    iterations: 24,
    seed: 7,
    snapshotEvery: 9,
    onSnapshot: (snapshot) => taken.push(snapshot),
  })

  it('saves on schedule and once more at the end', () => {
    expect(taken.map((s) => s.iteration)).toEqual([9, 18, 24])
  })

  it('ends exactly where the unbroken run ends, through bytes, after two stops', () => {
    // First process stops at 9, a second carries on to 15, a third finishes.
    let saved: Uint8Array = encodeSnapshot(taken[0])
    trainVectorCfr(SMALL, {
      iterations: 15,
      seed: 7,
      resume: decodeSnapshot(saved),
      onSnapshot: (snapshot) => (saved = encodeSnapshot(snapshot)),
    })
    let last: VectorCfrSnapshot | undefined
    const resumed = trainVectorCfr(SMALL, {
      iterations: 24,
      seed: 7,
      resume: decodeSnapshot(saved),
      onSnapshot: (snapshot) => (last = snapshot),
    })
    expect(resumed.iterations).toBe(24)
    // Same keys in the same order with the same doubles, not merely close ones.
    expect([...resumed.strategy]).toEqual([...whole.strategy])
    expect([...resumed.visits]).toEqual([...whole.visits])
    expect(last).toEqual(taken[2])
  }, 60_000)

  it('is not changed by taking snapshots', () => {
    const plain = trainVectorCfr(SMALL, { iterations: 24, seed: 7 })
    expect([...plain.strategy]).toEqual([...whole.strategy])
  }, 60_000)

  it('refuses a checkpoint from another run', () => {
    const resume = taken[0]
    expect(() => trainVectorCfr(SMALL, { iterations: 24, seed: 8, resume })).toThrow(/seed/)
    expect(() => trainVectorCfr({ ...SMALL, stack: 5 }, { iterations: 24, seed: 7, resume })).toThrow(/another game/)
    expect(() => trainVectorCfr(SMALL, { iterations: 5, seed: 7, resume })).toThrow(/already at 9/)
  })

  it('refuses a checkpoint that was cut short', () => {
    const bytes = encodeSnapshot(taken[0])
    expect(() => decodeSnapshot(bytes.subarray(0, bytes.length - 8))).toThrow(/cut short/)
  })
})

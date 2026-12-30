import { describe, expect, it } from 'vitest'
import { loadProtocol, PROTOCOL } from '../../rsi/harness/thresholds'

describe('protocol', () => {
  it('ships fully unlocked placeholders', () => {
    expect(Object.values(PROTOCOL).every((v) => v === null)).toBe(true)
  })
  it('loads unlocked without requireLocked', () => {
    expect(loadProtocol(false)).toBe(PROTOCOL)
    expect(() => loadProtocol()).toThrow(/not locked/)
  })
  it('throws when requireLocked and any field is null', () => {
    expect(() => loadProtocol(true)).toThrow(/not locked/)
    expect(() => loadProtocol(true, { ...PROTOCOL, minMargin: 1, pairsPerRung: 2, alpha: 0.05, roundBudget: 3 })).toThrow(/maxRounds/)
  })
  it('accepts a fully set protocol', () => {
    const full = { minMargin: 1, pairsPerRung: 2, alpha: 0.05, roundBudget: 3, maxRounds: 4 }
    expect(loadProtocol(true, full)).toEqual(full)
  })
})

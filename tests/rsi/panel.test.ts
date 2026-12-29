import { describe, expect, it } from 'vitest'
import { seedRange, seedsFor, type PanelName, type SeedPurpose } from '../../rsi/harness/panel'

describe('seed ranges', () => {
  it('are deterministic', () => {
    expect(seedRange('search', 3, 'propose')).toEqual(seedRange('search', 3, 'propose'))
  })
  it('never overlap across panel, round, purpose', () => {
    const panels: PanelName[] = ['search', 'heldout', 'vault']
    const purposes: SeedPurpose[] = ['propose', 'retest']
    const ranges: { start: number; end: number }[] = []
    for (let round = 0; round < 10; round++) for (const p of panels) for (const u of purposes) ranges.push(seedRange(p, round, u))
    ranges.sort((a, b) => a.start - b.start)
    for (let i = 1; i < ranges.length; i++) expect(ranges[i].start).toBeGreaterThanOrEqual(ranges[i - 1].end)
    expect(new Set(ranges.map((r) => r.start)).size).toBe(ranges.length)
  })
  it('propose and retest seeds are disjoint', () => {
    const a = new Set(seedsFor('search', 2, 'propose', 500))
    expect(seedsFor('search', 2, 'retest', 500).some((s) => a.has(s))).toBe(false)
  })
  it('rejects bad input', () => {
    expect(() => seedRange('search', -1, 'propose')).toThrow()
    expect(() => seedsFor('search', 0, 'propose', 2_000_000)).toThrow()
  })
})

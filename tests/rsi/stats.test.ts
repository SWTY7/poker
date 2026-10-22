import { describe, expect, it } from 'vitest'
import { ciLowerBound, holmAdjust, holmThresholds, normalCdf, normalInverse, pairedDifference, requiredPairs, wilsonInterval } from '../../rsi/harness/stats'

describe('stats', () => {
  it('wilson 50/100 at z=1.96', () => {
    const [lo, hi] = wilsonInterval(50, 100, 1.96)
    expect(lo).toBeCloseTo(0.404, 3)
    expect(hi).toBeCloseTo(0.596, 3)
  })
  it('wilson stays inside [0,1] at the edges', () => {
    const [lo, hi] = wilsonInterval(0, 10, 1.96)
    expect(lo).toBe(0)
    expect(hi).toBeGreaterThan(0)
    expect(wilsonInterval(10, 10, 1.96)[1]).toBe(1)
  })
  it('paired difference', () => {
    const r = pairedDifference([3, 5, 7, 9], [1, 2, 3, 4])
    expect(r.n).toBe(4)
    expect(r.mean).toBeCloseTo(3.5, 10)
    expect(r.se).toBeCloseTo(Math.sqrt((1.5 ** 2 + 0.5 ** 2 + 0.5 ** 2 + 1.5 ** 2) / 3 / 4), 10)
    expect(() => pairedDifference([1, 2], [1])).toThrow()
  })
  it('ci lower bound', () => {
    expect(ciLowerBound(2, 0.5, 2)).toBe(1)
  })
  it('required pairs', () => {
    expect(requiredPairs(10, 5, 2)).toBe(16)
    expect(requiredPairs(10, 5, 1.96)).toBe(16)
    expect(requiredPairs(10, 3, 2)).toBe(45)
  })
  it('normal cdf and inverse', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7)
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4)
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 4)
    expect(normalInverse(0.975)).toBeCloseTo(1.959964, 5)
    expect(normalInverse(0.5)).toBeCloseTo(0, 9)
    expect(normalInverse(0.001)).toBeCloseTo(-3.090232, 5)
    expect(() => normalInverse(0)).toThrow()
  })
  it('holm thresholds and adjustment', () => {
    expect(holmThresholds(4, 0.05)).toEqual([0.05 / 4, 0.05 / 3, 0.05 / 2, 0.05])
    const adj = holmAdjust([0.04, 0.01, 0.03])
    expect(adj[1]).toBeCloseTo(0.03, 10)
    expect(adj[2]).toBeCloseTo(0.06, 10)
    expect(adj[0]).toBeCloseTo(0.06, 10)
  })
})

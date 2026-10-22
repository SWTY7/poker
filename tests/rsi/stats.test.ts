import { describe, expect, it } from 'vitest'
import { ciLowerBound, holmAdjust, holmThresholds, holmZThresholds, promoteDecision, requiredPairsHalfWidth, requiredPairsPower,normalCdf, normalInverse, pairedDifference, requiredPairs, wilsonInterval } from '../../rsi/harness/stats'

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
  it('half-width pairs is the old requiredPairs', () => {
    expect(requiredPairsHalfWidth(10, 3, 2)).toBe(45)
  })
  it('power-aware pairs: sigma 10, margin 5, alpha .05 one-sided, 80% power', () => {
    // ((1.644854 + 0.841621) * 10 / 5)^2 = 24.73 -> 25; the half-width formula would say 11.
    expect(requiredPairsPower(10, 5, 1.644854, 0.841621)).toBe(25)
    expect(requiredPairsHalfWidth(10, 5, 1.644854)).toBe(11)
  })
  it('holm z thresholds, m=4 alpha=.05', () => {
    const z = holmZThresholds(4, 0.05)
    expect(z[0]).toBeCloseTo(2.241403, 4)
    expect(z[1]).toBeCloseTo(2.128045, 4)
    expect(z[2]).toBeCloseTo(1.959964, 4)
    expect(z[3]).toBeCloseTo(1.644854, 4)
  })
  it('promoteDecision uses the lower bound against the margin', () => {
    const diff = { mean: 3, se: 1, n: 100 }
    const r = promoteDecision(diff, 1.96, 1)
    expect(r.promote).toBe(true)
    expect(r.lowerBound).toBeCloseTo(1.04, 10)
    expect(promoteDecision(diff, 2.241403, 1).promote).toBe(false)
    expect(promoteDecision(diff, 1.96, 1.05).promote).toBe(false)
  })
  it('wilson validates inputs', () => {
    expect(() => wilsonInterval(5, 0, 1.96)).toThrow()
    expect(() => wilsonInterval(-1, 10, 1.96)).toThrow()
    expect(() => wilsonInterval(11, 10, 1.96)).toThrow()
    expect(() => wilsonInterval(1.5, 10, 1.96)).toThrow()
    expect(() => wilsonInterval(5, 10, NaN)).toThrow()
    expect(() => wilsonInterval(5, 10, -1)).toThrow()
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

import { describe, expect, it } from 'vitest'
import { exploitability } from '../../src/gto/exploitability'
import { uniformStrategy } from '../../src/gto/game'
import { kuhn } from '../../src/gto/kuhn'
import { cfrTrainer, exploitCurve, meanSd, mccfrTrainer } from '../../rsi/oracle/exploit-curve'

describe('RSI oracle evaluator', () => {
  it('Kuhn uniform-random exploitability is the hand-derived value', () => {
    // Best response to uniform play: seat 0 wins 1/2, seat 1 wins 1/6 + 1/4 = 5/12
    // per hand (each worked out by hand over the three cards); half of the sum
    // is (1/2 + 5/12) / 2 = 11/24.
    expect(exploitability(kuhn, uniformStrategy(kuhn))).toBeCloseTo(11 / 24, 12)
  })

  it('a long CFR+ run on Kuhn is nearly unexploitable', () => {
    const curve = exploitCurve(kuhn, cfrTrainer({ plus: true, linearAveraging: true }), [2000], { sampled: false })
    expect(curve.points[0].mean).toBeLessThan(0.005)
  })

  it('the CFR+ curve does not increase as the budget grows', () => {
    const curve = exploitCurve(kuhn, cfrTrainer({ plus: true, linearAveraging: true }), [50, 500, 5000], {
      sampled: false,
    })
    const means = curve.points.map((p) => p.mean)
    for (let i = 1; i < means.length; i++) expect(means[i]).toBeLessThanOrEqual(means[i - 1] * 1.05)
  })

  it('sampled curves are reproducible for fixed seeds and report mean and sd', () => {
    const a = exploitCurve(kuhn, mccfrTrainer(), [200], { sampled: true, seeds: [1, 2, 3] })
    const b = exploitCurve(kuhn, mccfrTrainer(), [200], { sampled: true, seeds: [1, 2, 3] })
    expect(a).toEqual(b)
    expect(a.points[0].values).toHaveLength(3)
    expect(a.points[0].sd).toBeGreaterThan(0)
  })

  it('meanSd matches a known sample', () => {
    const { mean, sd } = meanSd([2, 4, 4, 4, 5, 5, 7, 9])
    expect(mean).toBe(5)
    expect(sd).toBeCloseTo(Math.sqrt(32 / 7), 12)
  })
})

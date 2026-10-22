import { describe, expect, it } from 'vitest'
import { exploitability } from '../../src/gto/exploitability'
import { uniformStrategy } from '../../src/gto/game'
import { kuhn } from '../../src/gto/kuhn'
import { CHANCE, type Game } from '../../src/gto/game'
import { leduc } from '../../src/gto/leduc'
import { createDefaultRule } from '../../src/gto/variants/default'
import { createDcfrRule } from '../../src/gto/variants/reference/dcfr'
import { createLinearRule } from '../../src/gto/variants/reference/linear'
import { cfrTrainer, exploitCurve, meanSd, mccfrTrainer } from '../../rsi/oracle/exploit-curve'

/**
 * A separate best-response computation, written differently from
 * src/gto/exploitability.ts (which sweeps greedy choices to a fixed point).
 * Here: enumerate every history once with its probability of being reached by
 * chance and the uniform opponent, then solve bottom-up. At each information
 * set of the responder the best action maximises the reach-weighted value
 * summed over the histories in that set; a history's value follows that
 * choice. Memoised on the action path. Returns (BR0 + BR1) / 2 against uniform play.
 */
function independentUniformExploitability<S>(game: Game<S>): number {
  let total = 0
  for (const responder of [0, 1] as const) {
    interface Rec { state: S; reach: number }
    const byInfoSet = new Map<string, Rec[]>()
    const states = new Map<string, S>()
    const reachOf = new Map<string, number>()
    const collect = (state: S, path: string, reach: number) => {
      states.set(path, state)
      reachOf.set(path, reach)
      if (game.isTerminal(state)) return
      const actor = game.actor(state)
      if (actor === CHANCE) {
        for (const o of game.chanceOutcomes(state)) collect(game.apply(state, o.action), `${path}/${o.action}`, reach * o.probability)
        return
      }
      const actions = game.legalActions(state)
      if (actor === responder) {
        const key = game.infoSet(state)
        byInfoSet.set(key, [...(byInfoSet.get(key) ?? []), { state, reach }])
        for (const a of actions) collect(game.apply(state, a), `${path}/${a}`, reach)
      } else {
        for (const a of actions) collect(game.apply(state, a), `${path}/${a}`, reach / actions.length)
      }
    }
    collect(game.root(), '', 1)

    const sign = responder === 0 ? 1 : -1
    const valueMemo = new Map<string, number>()
    const choiceMemo = new Map<string, string>()
    const pathOf = new Map<S, string>()
    for (const [p, s] of states) pathOf.set(s, p)

    const choose = (key: string): string => {
      const known = choiceMemo.get(key)
      if (known !== undefined) return known
      let bestAction = ''
      let bestValue = -Infinity
      const recs = byInfoSet.get(key) as Rec[]
      for (const a of game.legalActions(recs[0].state)) {
        let sum = 0
        for (const r of recs) sum += r.reach * value(`${pathOf.get(r.state)}/${a}`)
        if (sum > bestValue) {
          bestValue = sum
          bestAction = a
        }
      }
      choiceMemo.set(key, bestAction)
      return bestAction
    }
    const value = (path: string): number => {
      const memo = valueMemo.get(path)
      if (memo !== undefined) return memo
      const state = states.get(path) as S
      let v: number
      if (game.isTerminal(state)) v = sign * game.utility(state)
      else {
        const actor = game.actor(state)
        if (actor === CHANCE) v = game.chanceOutcomes(state).reduce((s, o) => s + o.probability * value(`${path}/${o.action}`), 0)
        else if (actor === responder) v = value(`${path}/${choose(game.infoSet(state))}`)
        else {
          const actions = game.legalActions(state)
          v = actions.reduce((s, a) => s + value(`${path}/${a}`), 0) / actions.length
        }
      }
      valueMemo.set(path, v)
      return v
    }
    total += value('')
  }
  return total / 2
}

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

  it('mccfrTrainer scores a candidate variant (instance or factory) and ignores plus', () => {
    const viaFactory = mccfrTrainer({ variant: () => createDcfrRule() })(kuhn, 300, 3)
    const viaDirect = mccfrTrainer({ variant: createDefaultRule(true) })(kuhn, 300, 3)
    const viaPlus = mccfrTrainer({ plus: true })(kuhn, 300, 3)
    expect(viaDirect).toEqual(viaPlus)
    expect(viaFactory).not.toEqual(viaPlus)
    expect(exploitability(kuhn, viaFactory)).toBeLessThan(exploitability(kuhn, uniformStrategy(kuhn)))
    // plus is ignored when a variant is given
    expect(mccfrTrainer({ plus: true, variant: createDefaultRule(false) })(kuhn, 300, 3)).toEqual(mccfrTrainer({ plus: false })(kuhn, 300, 3))
  })

  it('reference DCFR and Linear rules learn on Leduc (far below uniform)', () => {
    const uniform = exploitability(leduc, uniformStrategy(leduc))
    for (const variant of [() => createDcfrRule(1.5, 0, 2), () => createLinearRule(false)]) {
      const curve = exploitCurve(leduc, mccfrTrainer({ variant }), [2000], { sampled: true, seeds: [1, 2] })
      expect(curve.points[0].mean).toBeLessThan(uniform / 4)
    }
  })

  it('Leduc: exploitability of uniform play matches an independent best-response computation', () => {
    expect(exploitability(leduc, uniformStrategy(leduc))).toBeCloseTo(independentUniformExploitability(leduc), 10)
    expect(independentUniformExploitability(kuhn)).toBeCloseTo(11 / 24, 12)
  })

  it('meanSd matches a known sample', () => {
    const { mean, sd } = meanSd([2, 4, 4, 4, 5, 5, 7, 9])
    expect(mean).toBe(5)
    expect(sd).toBeCloseTo(Math.sqrt(32 / 7), 12)
  })
})

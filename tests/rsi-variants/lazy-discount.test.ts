import { describe, expect, it } from 'vitest'
import { kuhn } from '../../src/gto/kuhn'
import { leduc } from '../../src/gto/leduc'
import { exploitability } from '../../src/gto/exploitability'
import { trainMccfr } from '../../src/gto/mccfr'
import { createRng } from '../../src/utils/random'
import createEager from '../../src/gto/variants/candidates/b-discount'
import { createLazyDiscountRule } from '../../src/gto/variants/lazy-discount'
import type { Game } from '../../src/gto/game'

const GAMES: [string, Game<unknown>][] = [
  ['kuhn', kuhn as Game<unknown>],
  ['leduc', leduc as Game<unknown>],
]

describe('lazy discount equals eager b-discount', () => {
  for (const [name, game] of GAMES) {
    for (const seed of [1, 2, 3]) {
      for (const budget of [100, 1000, 3000]) {
        it(`${name} seed ${seed} budget ${budget}`, () => {
          const eager = trainMccfr(game, budget, { variant: createEager(), rng: createRng(seed) })
          const rule = createLazyDiscountRule()
          const lazy = trainMccfr(game, budget, { variant: rule, rng: createRng(seed) })
          expect(lazy.nodeCount).toBe(eager.nodeCount)
          let maxDiff = 0
          for (const [key, probs] of eager.strategy) {
            const other = lazy.strategy.get(key)!
            for (let i = 0; i < probs.length; i++) maxDiff = Math.max(maxDiff, Math.abs(probs[i] - other[i]))
          }
          const e = exploitability(game, eager.strategy)
          const l = exploitability(game, lazy.strategy)
          const rel = Math.abs(e - l) / Math.abs(e)
          console.log(`${name} s${seed} b${budget} maxDiff=${maxDiff.toExponential(2)} relExploit=${rel.toExponential(2)}`)
          expect(maxDiff).toBeLessThanOrEqual(1e-9)
          expect(rel).toBeLessThanOrEqual(1e-9)
          // Nodes never reached on an opponent pass have no visit entry (and zero weight).
          expect(rule.visits.size).toBeLessThanOrEqual(lazy.nodeCount)
        })
      }
    }
  }
})

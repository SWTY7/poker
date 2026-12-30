import { describe, expect, it } from 'vitest'
import { train } from '../../src/gto/cfr'
import { exploitability, strategyValue } from '../../src/gto/exploitability'
import { CHANCE, infoSets, uniformStrategy } from '../../src/gto/game'
import { trainMccfr } from '../../src/gto/mccfr'
import { createRng } from '../../src/utils/random'
import { liarsDice } from '../../rsi/heldout/liars-dice'

/** Independent brute force: value to player 0 of uniform play, no Game interface. */
function bruteForceUniformValue(): number {
  const ladder = [
    [1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3],
  ] // [quantity, face]
  let total = 0
  for (let d0 = 1; d0 <= 3; d0++) {
    for (let d1 = 1; d1 <= 3; d1++) {
      const dice = [d0, d1]
      // last = index of the last bid (-1 none); moves made = number of bids so far.
      const value = (last: number, bidsMade: number): number => {
        const mover = bidsMade % 2
        const options: number[] = []
        let sum = 0
        if (last >= 0) {
          const [q, f] = ladder[last]
          const bidTrue = dice.filter((d) => d === f).length >= q
          const bidder = 1 - mover
          const winner = bidTrue ? bidder : mover
          sum += winner === 0 ? 1 : -1
          options.push(-1)
        }
        for (let b = last + 1; b < 6; b++) {
          options.push(b)
          sum += value(b, bidsMade + 1)
        }
        return sum / options.length
      }
      total += value(-1, 0) / 9
    }
  }
  return total
}

describe('held-out Liar\'s Dice', () => {
  it('has a small information-set count', () => {
    const sets = infoSets(uniformStrategy(liarsDice))
    expect(sets.length).toBeGreaterThan(50)
    expect(sets.length).toBeLessThanOrEqual(300)
  }, 30_000)

  it('chance probabilities sum to one and play is well formed', () => {
    const root = liarsDice.root()
    expect(liarsDice.actor(root)).toBe(CHANCE)
    const probs = liarsDice.chanceOutcomes(root).reduce((s, o) => s + o.probability, 0)
    expect(probs).toBeCloseTo(1, 12)
  }, 30_000)

  it('uniform strategy value matches the independent brute force', () => {
    const value = strategyValue(liarsDice, uniformStrategy(liarsDice))
    expect(value).toBeCloseTo(bruteForceUniformValue(), 12)
  }, 30_000)

  it('exploitability is positive for uniform play and bounded by the payoff range', () => {
    const e = exploitability(liarsDice, uniformStrategy(liarsDice))
    expect(e).toBeGreaterThan(0.1)
    expect(e).toBeLessThanOrEqual(1)
  }, 30_000)

  it('CFR+ converges to near zero and to the same game value as the best-response sum implies', () => {
    const result = train(liarsDice, 3000, { plus: true, linearAveraging: true })
    expect(exploitability(liarsDice, result.strategy)).toBeLessThan(0.01)
    // At equilibrium, strategyValue is the game value and exploitability is ~0.
    expect(Math.abs(strategyValue(liarsDice, result.strategy) - result.value)).toBeLessThan(0.02)
  }, 30_000)

  it('sampled trainer improves with budget at the chosen budgets', () => {
    const at = (budget: number) =>
      exploitability(liarsDice, trainMccfr(liarsDice, budget, { plus: true, rng: createRng(1) }).strategy)
    expect(at(2000)).toBeLessThan(at(200))
  }, 30_000)
})

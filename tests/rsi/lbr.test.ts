import { describe, expect, it } from 'vitest'
import { classFromLabel, classOf, COMBO_A, COMBO_B, COMBO_COUNT, comboId } from '../../src/math/combos'
import { evaluateHand } from '../../src/poker/fast/eval7'
import { abstractHoldem, DEFAULT_HOLDEM, type HoldemState } from '../../src/gto/holdem/abstract-holdem'
import type { BlueprintFile } from '../../src/gto/holdem/blueprint'
import { createRng } from '../../src/utils/random'
import {
  buildRunoutTable,
  deadMaskOf,
  equityFromTable,
  exploiterEvs,
  lbr,
  Policy,
  updateWeights,
} from '../../rsi/oracle/lbr'

// card = rank * 4 + suit; rank 0 is a deuce, 12 an ace; suits c d h s.
const card = (rank: number, suit: number) => rank * 4 + suit

function onlyCombos(pairs: [number, number][], weights: number[]): Float64Array {
  const w = new Float64Array(COMBO_COUNT)
  pairs.forEach(([a, b], i) => {
    w[comboId(a, b)] = weights[i]
  })
  return w
}

function bruteEquity(mine: number[], board: number[], range: [number, number][], weights: number[]): number {
  const dead = new Set([...mine, ...board])
  const remaining = []
  for (let c = 0; c < 52; c++) if (!dead.has(c)) remaining.push(c)
  let num = 0
  let den = 0
  range.forEach(([a, b], i) => {
    const completions: number[][] = []
    if (board.length === 5) completions.push([])
    else for (const c of remaining) if (c !== a && c !== b) completions.push([c])
    for (const extra of completions) {
      const full = [...board, ...extra]
      const m = evaluateHand([...mine, ...full])
      const t = evaluateHand([a, b, ...full])
      num += weights[i] * (m > t ? 1 : m === t ? 0.5 : 0)
      den += weights[i]
    }
  })
  return num / den
}

describe('lbr range update', () => {
  it('multiplies weights by the blueprint probability of the observed action', () => {
    const game = abstractHoldem(DEFAULT_HOLDEM)
    const mine = [card(0, 0), card(0, 1)] // 2c 2d, the exploiter's hand
    const state: HoldemState = {
      hole: [[card(12, 0), card(12, 1)], mine],
      board: [],
      street: 0,
      betting: '',
      past: [],
      contributions: [0.5, 1],
      folded: -1,
      allIn: false,
    }
    // Seat 0 (the blueprint player) held AA; legal: f c h p a. It took 'p'.
    const aa = classFromLabel('AA')
    const file: BlueprintFile = {
      options: DEFAULT_HOLDEM,
      iterations: 0,
      strategy: { [`0|${aa}|`]: [0, 0, 0, 500, 500] },
    }
    const weights = new Float64Array(COMBO_COUNT).fill(1)
    updateWeights(game, new Policy(file), weights, { state, index: 3 }, 0, mine, [])
    expect(weights[comboId(card(12, 2), card(12, 3))]).toBeCloseTo(0.5, 12) // AA: key present, p = 0.5
    expect(weights[comboId(card(12, 2), card(11, 2))]).toBeCloseTo(0.2, 12) // AKs: key missing, uniform over 5
    expect(weights[comboId(card(0, 0), card(5, 0))]).toBe(0) // blocked by the exploiter's 2c
    expect(weights[comboId(card(0, 2), card(0, 3))]).toBeCloseTo(0.2, 12)
    expect(classOf(card(12, 2), card(12, 3))).toBe(aa)
  })
})

describe('lbr equity', () => {
  const rng = () => createRng(5)

  it('matches brute force on a river spot', () => {
    const mine = [card(12, 3), card(12, 2)]
    const board = [card(0, 0), card(5, 1), card(7, 2), card(9, 0), card(1, 3)]
    const range: [number, number][] = [
      [card(12, 0), card(11, 0)],
      [card(9, 1), card(3, 3)],
      [card(5, 2), card(5, 3)],
      [card(12, 1), card(12, 0)],
    ]
    const weights = [2, 1, 1, 3]
    const w = onlyCombos(range, weights)
    const active = new Uint8Array(COMBO_COUNT)
    range.forEach(([a, b]) => (active[comboId(a, b)] = 1))
    const table = buildRunoutTable(mine, board, 32, active, rng())
    expect(table.runs).toBe(1)
    expect(equityFromTable(table, w)).toBeCloseTo(bruteEquity(mine, board, range, weights), 12)
  })

  it('matches brute force on a turn spot (exact enumeration)', () => {
    const mine = [card(10, 3), card(9, 3)]
    const board = [card(8, 3), card(2, 0), card(4, 1), card(11, 2)]
    const range: [number, number][] = [
      [card(12, 0), card(12, 1)],
      [card(3, 3), card(5, 3)],
      [card(11, 0), card(11, 1)],
    ]
    const weights = [1, 2, 1.5]
    const w = onlyCombos(range, weights)
    const active = new Uint8Array(COMBO_COUNT)
    range.forEach(([a, b]) => (active[comboId(a, b)] = 1))
    const table = buildRunoutTable(mine, board, 100, active, rng())
    expect(table.runs).toBe(52 - 6)
    expect(equityFromTable(table, w)).toBeCloseTo(bruteEquity(mine, board, range, weights), 12)
  })
})

describe('lbr fold accounting', () => {
  it('folding loses exactly the exploiter contribution', () => {
    const game = abstractHoldem(DEFAULT_HOLDEM)
    let s = game.root()
    s = game.apply(s, `${card(12, 0)},${card(12, 1)}`)
    s = game.apply(s, `${card(0, 0)},${card(5, 2)}`)
    s = game.apply(s, 'c') // SB limps
    s = game.apply(s, 'k')
    s = game.apply(s, `${card(7, 0)},${card(9, 1)},${card(3, 2)}`)
    s = game.apply(s, 'h') // seat 1 bets, seat 0 (the exploiter) faces it
    expect(game.actor(s)).toBe(0)
    const policy = new Policy({ options: DEFAULT_HOLDEM, iterations: 0, strategy: {} })
    const w = new Float64Array(COMBO_COUNT).fill(1)
    const evs = exploiterEvs(game, policy, s, 0, w, 8, createRng(1))
    const fold = evs.find((e) => e.action === 'f')
    expect(fold?.ev).toBe(-s.contributions[0])
    expect(game.utility(game.apply(s, 'f'))).toBe(-s.contributions[0])
    expect(deadMaskOf(s.hole[0])[card(12, 0)]).toBe(1)
  })
})

describe('lbr run', () => {
  it('is deterministic for a fixed seed and counts missing keys', () => {
    const file: BlueprintFile = { options: { stack: 10, buckets: 8, betCap: 2 }, iterations: 0, strategy: {} }
    const a = lbr(file, { hands: 6, seed: 3, runouts: 6 })
    const b = lbr(file, { hands: 6, seed: 3, runouts: 6 })
    expect(a).toEqual(b)
    expect(a.lookups).toBeGreaterThan(0)
    expect(a.missingKeys).toBe(a.lookups)
    expect(a.hands).toBe(6)
    expect(COMBO_A.length).toBe(COMBO_B.length)
  })
})

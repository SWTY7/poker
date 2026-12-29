import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildObservation } from '../../src/ai/observation'
import { BIG, FOLD, KEYS, SEAT, SLOTS, preflopKey, slotTargets, tableBucket, tableBuckets, type Options } from '../../src/gto/holdem/table-abstraction'
import { TableBlueprint, packTable, type TableFile } from '../../src/gto/holdem/table-blueprint'
import { BOARD_BYTES, TableTrainer, fillBoard, newTables, type BoardPool } from '../../src/gto/holdem/table-trainer'
import { classFromLabel } from '../../src/math/combos'
import { fromCardInts, toCardInts } from '../../src/poker/fast/cards'
import type { Card, Rank, Suit } from '../../src/poker/card'
import { Deck } from '../../src/poker/deck'
import { HoldemEngine } from '../../src/poker/game-engine'
import { createRng } from '../../src/utils/random'

const cards = (text: string) =>
  toCardInts(
    text.split(' ').map((c): Card => ({
      rank: c.slice(0, -1) as Card['rank'],
      suit: { c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' }[c.slice(-1)] as Card['suit'],
    })),
  )

describe('grouping hands on a board', () => {
  const flop = cards('Kh 7h 2c')
  it('puts better hands in better groups', () => {
    const order = ['7c 7d', 'As Kc', 'Ks 9s', '8c 8d', 'Qs Jd'].map((h) => tableBucket(cards(h), flop) >> 1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(new Set(order).size).toBeGreaterThan(3)
  })

  it('tells a flush draw from a hand of the same strength without one', () => {
    expect(tableBucket(cards('Ah Qh'), flop) & 1).toBe(1)
    expect(tableBucket(cards('As Qd'), flop) & 1).toBe(0)
  })

  it('has the unbeatable hand in the top group on the river', () => {
    const buckets = tableBuckets(cards('Kh 7h 2c 3h 9s'))
    expect(tableBucket(cards('Ah Qh'), cards('Kh 7h 2c 3h 9s'))).toBe(0)
    expect(buckets.length).toBe(1326)
  })
})

const facing = (over: Partial<Options>): Options => ({
  street: 1, level: 0, committed: 0, stack: 1000, opponentMax: 1000, pot: 60, raises: 0, callers: 0, bigBlind: 10, outOfPosition: false, smallBlind: false, limping: false, overbets: false, ...over,
})
const targetsFor = (over: Partial<Options>) => {
  const out = new Float64Array(SLOTS)
  slotTargets(facing(over), out)
  return [...out]
}

describe('what can be done', () => {
  it('never offers a fold when checking is free', () => {
    expect(targetsFor({})[FOLD]).toBe(0)
    expect(targetsFor({ level: 40 })[FOLD]).toBe(1)
  })
  it('offers no raise when everyone left is all in', () => {
    expect(targetsFor({ level: 300, opponentMax: 300, pot: 600 }).slice(2)).toEqual([0, 0, 0])
  })
  it('makes a bet that would commit the stack an all in', () => {
    const [, , small, big, jam] = targetsFor({ stack: 50, pot: 100 })
    expect([small, big]).toEqual([0, 0])
    expect(jam).toBe(50)
  })
})

/** A table that likes every option equally: whatever is on the menu comes back. */
const anything = new TableBlueprint(packTable(new Float32Array(KEYS * SLOTS).fill(1), {}))

describe('at a real table', () => {
  it('answers every spot of random hands with three to six players, only with legal actions', () => {
    const rng = createRng(5)
    let spots = 0
    for (let hand = 0; hand < 120; hand++) {
      const n = 3 + (hand % 4)
      const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: Math.round(60 + rng() ** 3 * 6000) }))
      const engine = new HoldemEngine(players, { smallBlind: 10, bigBlind: 20, ante: 0 }, rng)
      engine.startHand(new Deck(rng))
      while (engine.state.handInProgress) {
        const id = engine.state.players[engine.state.currentPlayerIndex].id
        const obs = buildObservation(engine, id)
        const mix = anything.strategyFor(obs)
        expect(mix).not.toBeNull()
        expect(mix!.reduce((sum, w) => sum + w.probability, 0)).toBeCloseTo(1, 6)
        // Never a hundred blinds into a pot of four, if an ordinary raise will do.
        const me = obs.players.find((p) => p.id === id)!
        const reach = Math.max(...obs.players.filter((p) => p !== me && !p.folded).map((p) => p.stack + p.betThisStreet)) - me.betThisStreet
        const shove = Math.min(me.stack, reach)
        if (shove > 20 * obs.bigBlind && shove > 4 * (obs.potSize + obs.toCall)) {
          expect(mix!.some((w) => w.action.type === 'all-in' || w.action.amount === obs.maxRaiseTo)).toBe(false)
        }
        for (const { action } of mix!) {
          expect(obs.legalActions).toContain(action.type)
          if (action.type === 'bet' || action.type === 'raise') {
            expect(action.amount).toBeGreaterThanOrEqual(Math.min(obs.minRaiseTo, obs.maxRaiseTo))
            expect(action.amount).toBeLessThanOrEqual(obs.maxRaiseTo)
          }
        }
        spots++
        engine.act(mix![Math.floor(rng() * mix!.length)].action)
      }
    }
    expect(spots).toBeGreaterThan(500)
  }, 60_000)

  it('still moves all in with a short stack, first in from the small blind', () => {
    const shipped = new TableBlueprint(JSON.parse(readFileSync('src/gto/holdem/table.json', 'utf-8')) as TableFile)
    const card = (rank: Rank, suit: Suit) => ({ rank, suit })
    const engine = new HoldemEngine(Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 240 })), { smallBlind: 10, bigBlind: 20, ante: 0 }, createRng(1))
    engine.startHand()
    for (let i = 0; i < 2; i++) engine.act({ playerId: engine.state.players[engine.state.currentPlayerIndex].id, type: 'fold' })
    const obs = buildObservation(engine, engine.state.players[engine.state.currentPlayerIndex].id)
    const mix = shipped.strategyFor({ ...obs, ownCards: [card('5', 'spades'), card('5', 'hearts')] })!
    const jam = mix.filter((w) => w.action.type === 'all-in' || w.action.amount === obs.maxRaiseTo).reduce((sum, w) => sum + w.probability, 0)
    expect(jam).toBeGreaterThan(0.5)
  })

  it('has an answer to a bet over the pot with deep stacks', () => {
    const shipped = new TableBlueprint(JSON.parse(readFileSync('src/gto/holdem/table.json', 'utf-8')) as TableFile)
    let folds = 0
    for (let seed = 0; seed < 40; seed++) {
      const engine = new HoldemEngine(Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 2000 })), { smallBlind: 10, bigBlind: 20, ante: 0 }, createRng(seed))
      engine.startHand(new Deck(createRng(seed)))
      const act = (type: 'fold' | 'call' | 'check' | 'raise' | 'bet', amount?: number) => engine.act({ playerId: engine.state.players[engine.state.currentPlayerIndex].id, type, amount })
      for (const step of ['fold', 'fold', 'fold'] as const) act(step)
      act('raise', 50)
      act('fold')
      act('call')
      act('bet', 165) // a pot and a half
      const mix = shipped.strategyFor(buildObservation(engine, engine.state.players[engine.state.currentPlayerIndex].id))
      expect(mix).not.toBeNull()
      folds += mix!.filter((w) => w.action.type === 'fold').reduce((sum, w) => sum + w.probability, 0)
    }
    // Neither giving up to every big bet nor paying off most of them.
    expect(folds / 40).toBeGreaterThan(0.35)
    expect(folds / 40).toBeLessThan(0.85)
  })

  it('leaves two-handed games to the heads-up blueprints', () => {
    const engine = new HoldemEngine([{ id: 'a', name: 'A', stack: 1000 }, { id: 'b', name: 'B', stack: 1000 }], { smallBlind: 5, bigBlind: 10, ante: 0 }, createRng(1))
    engine.startHand()
    expect(anything.strategyFor(buildObservation(engine, engine.state.players[engine.state.currentPlayerIndex].id))).toBeNull()
  })

  it('refuses a file made for other situations', () => {
    expect(() => new TableBlueprint({ version: 1, rows: btoa('abc'), trained: {} })).toThrow()
  })
})

describe('training', () => {
  it('learns to raise big hands and fold bad ones first to act', () => {
    const count = 12
    const pool: BoardPool = { boards: new Uint8Array(count * 5), buckets: new Uint8Array(count * BOARD_BYTES), count }
    for (let i = 0; i < count; i++) fillBoard(pool, i, createRng(i))
    expect(new Set(fromCardInts([...pool.boards.slice(0, 5)]).map((c) => c.rank + c.suit)).size).toBe(5)
    const tables = newTables(false)
    const trainer = new TableTrainer(pool, tables, 3)
    for (let i = 0; i < 15_000; i++) trainer.iterate()
    const share = (labels: string[], slot: number) => {
      const row = new Float64Array(SLOTS)
      for (const label of labels) {
        for (const seat of [SEAT.HJ, SEAT.EARLY]) {
          const key = preflopKey({ seat, raises: 0, callers: 0, raiser: -1, raisedBefore: false, level: 1, depth: 100 }, classFromLabel(label))
          for (let a = 0; a < SLOTS; a++) row[a] += tables.average[key * SLOTS + a]
        }
      }
      return row[slot] / row.reduce((a, b) => a + b, 0)
    }
    // Pairs only: over a pool of twelve boards, ace-king is worth whatever those twelve say.
    const good = ['AA', 'KK', 'QQ', 'JJ']
    const bad = ['72o', '83o', '92o', 'T3o', 'J2o', '62o', '84o']
    expect(share(good, FOLD)).toBeLessThan(0.15)
    expect(share(good, BIG)).toBeGreaterThan(2 * share(bad, BIG))
    expect(share(bad, FOLD)).toBeGreaterThan(0.5)
  }, 60_000)
})

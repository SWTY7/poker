import { describe, expect, it } from 'vitest'
import { CHANCE } from '../../src/gto/game'
import { abstractHoldem, type HoldemOptions, type HoldemState } from '../../src/gto/holdem/abstract-holdem'
import {
  buildPublicTree,
  comboBucket,
  trainVectorCfr,
  vectorKey,
  type PublicNode,
} from '../../src/gto/holdem/vector-cfr'
import { trainMccfr } from '../../src/gto/mccfr'
import { COMBO_A, COMBO_B, COMBO_CLASS, COMBO_COUNT, comboId, classOf } from '../../src/math/combos'
import { createRng } from '../../src/utils/random'

const OPTIONS: HoldemOptions = { stack: 20, buckets: 8, betCap: 3 }
const SMALL: HoldemOptions = { stack: 4, buckets: 8, betCap: 3 }

/** Deal a full random hand and play random legal actions, recording every decision state. */
function randomHand(game: ReturnType<typeof abstractHoldem>, rng: () => number) {
  let state = game.root()
  const actions: string[] = []
  const decisions: { state: HoldemState; actions: string[] }[] = []
  while (!game.isTerminal(state)) {
    const actor = game.actor(state)
    if (actor === CHANCE) {
      state = game.apply(state, game.sampleChance(state, rng))
      continue
    }
    decisions.push({ state, actions: [...actions] })
    const legal = game.legalActions(state)
    const action = legal[Math.floor(rng() * legal.length)]
    actions.push(action)
    state = game.apply(state, action)
  }
  return { final: state, decisions, actions }
}

/** Follow a betting action sequence down the public tree. */
function descend(root: PublicNode, actions: string[]): PublicNode {
  let node = root
  for (const action of actions) {
    const index = node.actions.indexOf(action)
    if (index < 0) throw new Error(`action ${action} not in tree node`)
    node = node.children[index]
  }
  return node
}

describe('vector CFR public tree and keys', () => {
  const game = abstractHoldem(OPTIONS)
  const { root } = buildPublicTree(OPTIONS)

  it('uses class ids that match the game', () => {
    for (let id = 0; id < COMBO_COUNT; id++) expect(COMBO_CLASS[id]).toBe(classOf(COMBO_A[id], COMBO_B[id]))
  })

  it('builds the same key as game.infoSet for 200 random states', () => {
    const rng = createRng(11)
    let checked = 0
    while (checked < 200) {
      const hand = randomHand(game, rng)
      for (const { state, actions } of hand.decisions) {
        const node = descend(root, actions)
        const player = game.actor(state) as number
        expect(node.kind).toBe('decision')
        expect(node.player).toBe(player)
        const hole = state.hole[player] as [number, number]
        const bucket = comboBucket(state.street, hole, state.board, OPTIONS.buckets)
        expect(vectorKey(node, bucket)).toBe(game.infoSet(state))
        expect(node.actions).toEqual(game.legalActions(state))
        checked++
      }
    }
  })

  it('matches the number of decision and terminal nodes of the real betting tree', () => {
    for (const options of [OPTIONS, SMALL, { ...OPTIONS, betCap: 2 }]) {
      const g = abstractHoldem(options)
      const tree = buildPublicTree(options)
      // Walk one fixed deal through the real game, counting non-chance nodes.
      const rng = createRng(5)
      let state = g.root()
      state = g.apply(state, '0,1')
      state = g.apply(state, '2,3')
      let nodes = 0
      let decisions = 0
      const visit = (s: HoldemState): void => {
        // Deal public cards with placeholders; the betting tree does not depend on them.
        while (!g.isTerminal(s) && g.actor(s) === CHANCE) {
          s = g.apply(s, g.sampleChance(s, rng))
        }
        nodes++
        if (g.isTerminal(s)) return
        decisions++
        for (const action of g.legalActions(s)) visit(g.apply(s, action))
      }
      visit(state)
      expect(tree.nodeCount).toBe(nodes)
      expect(tree.decisionCount).toBe(decisions)
    }
  })
})

describe('vector CFR terminal values', () => {
  it('matches game.utility for sampled terminals and hero combos', () => {
    const game = abstractHoldem(SMALL)
    const rng = createRng(3)
    let checked = 0
    let seen = 0
    trainVectorCfr(SMALL, {
      iterations: 3,
      seed: 99,
      probe: ({ node, hero, board, ro, out, off }) => {
        seen++
        if (seen % 7 !== 0) return
        for (let k = 0; k < 6; k++) {
          const h = Math.floor(rng() * COMBO_COUNT)
          const hCards = [COMBO_A[h], COMBO_B[h]]
          if (board.includes(hCards[0]) || board.includes(hCards[1])) continue
          let expected = 0
          for (let o = 0; o < COMBO_COUNT; o++) {
            const oCards = [COMBO_A[o], COMBO_B[o]]
            if (ro[o] === 0) continue
            if (oCards.some((card) => hCards.includes(card) || board.includes(card))) continue
            const hole = hero === 0 ? [hCards, oCards] : [oCards, hCards]
            const state: HoldemState = {
              hole,
              board: [...board],
              street: 4,
              betting: '',
              past: [],
              contributions: [...node.contributions],
              folded: node.folded,
              allIn: true,
            }
            const u = game.utility(state)
            expected += ro[o] * (hero === 0 ? u : -u)
          }
          expect(out[off + h]).toBeCloseTo(expected, 9)
          checked++
        }
      },
    })
    expect(checked).toBeGreaterThan(100)
  }, 60_000)

  it('keeps the table of combo ids consistent', () => {
    expect(comboId(COMBO_A[100], COMBO_B[100])).toBe(100)
  })
})

describe('vector CFR strategies', () => {
  it('returns normalised rows whose keys the sampled trainer also reaches', () => {
    const vector = trainVectorCfr(SMALL, { iterations: 40, seed: 7 })
    expect(vector.iterations).toBe(40)
    expect(vector.strategy.size).toBeGreaterThan(100)
    for (const row of vector.strategy.values()) {
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
      for (const p of row) expect(p).toBeGreaterThanOrEqual(0)
    }
    const sampled = trainMccfr(abstractHoldem(SMALL), 6000, { rng: createRng(1), plus: true })
    const reached = new Set([...sampled.strategy.keys()])
    const visited = [...vector.visits].filter(([, v]) => v >= 1).map(([k]) => k)
    expect(visited.length).toBeGreaterThan(100)
    const missing = visited.filter((key) => !reached.has(key))
    // Both are supersets of the keys that matter; rare keys may differ by chance.
    expect(missing.length / visited.length).toBeLessThan(0.02)
    // And the action counts agree wherever both have the key.
    for (const key of visited) {
      const other = sampled.strategy.get(key)
      if (other) expect(vector.strategy.get(key)!.length).toBe(other.length)
    }
  }, 120_000)
})

import { COMBO_A, COMBO_B, COMBO_COUNT } from '../../src/math/combos'
import { DECK_SIZE, type CardInt } from '../../src/poker/fast/cards'
import { evaluateHand } from '../../src/poker/fast/eval7'
import { CHANCE, type Game } from '../../src/gto/game'
import { abstractHoldem, type HoldemState } from '../../src/gto/holdem/abstract-holdem'
import type { BlueprintFile } from '../../src/gto/holdem/blueprint'
import { createRng, type Rng } from '../../src/utils/random'

/**
 * Local best response (Lisy and Bowling 2017) for heads-up abstracted Hold'em
 * blueprints. A cheap lower bound on exploitability: the exploiter keeps the
 * Bayes-updated range of the blueprint player, and at each of its own
 * decisions picks the action with the best one-step EV, assuming it checks
 * the hand down afterwards. See docs/decisions/2026-10-23-rsi-lbr-vector-cfr.md.
 */

export interface LbrOptions {
  /** Deals; each is played with the exploiter in both seats (2 * hands games). */
  hands: number
  seed: number
  /** Sampled board completions per equity estimate (default 32). */
  runouts?: number
}

export interface LbrResult {
  bb100: number
  se: number
  hands: number
  missingKeys: number
  lookups: number
}

const BOARD_SIZE = [0, 3, 4, 5]

/** Blueprint lookups: normalised probabilities per key, null when the key is missing. */
export class Policy {
  private cache = new Map<string, number[] | null>()
  constructor(private file: BlueprintFile) {}

  probs(key: string, n: number): number[] | null {
    let hit = this.cache.get(key)
    if (hit === undefined) {
      const raw = Object.prototype.hasOwnProperty.call(this.file.strategy, key) ? this.file.strategy[key] : undefined
      if (!raw) hit = null
      else {
        const total = raw.reduce((s, v) => s + v, 0)
        hit = total > 0 ? raw.map((v) => v / total) : raw.map(() => 1 / raw.length)
      }
      this.cache.set(key, hit)
    }
    if (hit && hit.length !== n) return null
    return hit
  }
}

export interface OppDecision {
  state: HoldemState
  /** Index into legalActions(state) of the action taken. */
  index: number
}

function stateWithHole(s: HoldemState, opp: number, me: number, myHole: CardInt[], a: number, b: number): HoldemState {
  const hole: CardInt[][] = [[], []]
  hole[me] = myHole
  hole[opp] = [a, b]
  return { ...s, hole }
}

export function deadMaskOf(cards: readonly CardInt[]): Uint8Array {
  const dead = new Uint8Array(DECK_SIZE)
  for (const c of cards) dead[c] = 1
  return dead
}

/**
 * Bayes update: multiply each live combo's weight by the blueprint's
 * probability that a player holding it takes the observed action. Combos
 * blocked by the exploiter's hand or the board get weight zero. Missing keys
 * are uniform, as in play.
 */
export function updateWeights(
  game: Game<HoldemState>,
  policy: Policy,
  weights: Float64Array,
  decision: OppDecision,
  opp: number,
  myHole: CardInt[],
  board: readonly CardInt[],
): void {
  const dead = deadMaskOf([...myHole, ...board])
  const legal = game.legalActions(decision.state)
  for (let c = 0; c < COMBO_COUNT; c++) {
    if (weights[c] === 0) continue
    const a = COMBO_A[c]
    const b = COMBO_B[c]
    if (dead[a] || dead[b]) {
      weights[c] = 0
      continue
    }
    const key = game.infoSet(stateWithHole(decision.state, opp, 1 - opp, myHole, a, b))
    const p = policy.probs(key, legal.length)
    weights[c] *= p ? p[decision.index] : 1 / legal.length
  }
  normalise(weights)
}

function normalise(weights: Float64Array): void {
  let max = 0
  for (let c = 0; c < COMBO_COUNT; c++) if (weights[c] > max) max = weights[c]
  if (max > 0 && max < 1e-100) for (let c = 0; c < COMBO_COUNT; c++) weights[c] /= max
}

/** Outcome of the exploiter's hand against each opponent combo on each board completion. */
export interface RunoutTable {
  runs: number
  /** runs * COMBO_COUNT: 1 win, 0.5 tie, 0 loss, -1 not applicable. */
  outcomes: Float32Array
}

/**
 * Completions: river exact; turn enumerated when `runouts` covers every card,
 * otherwise sampled without replacement; flop sampled. Only combos flagged in
 * `active` are scored.
 */
export function buildRunoutTable(
  myHole: readonly CardInt[],
  board: readonly CardInt[],
  runouts: number,
  active: Uint8Array,
  rng: Rng,
): RunoutTable {
  const dead = deadMaskOf([...myHole, ...board])
  const remaining: CardInt[] = []
  for (let c = 0; c < DECK_SIZE; c++) if (!dead[c]) remaining.push(c)
  const need = 5 - board.length

  const sets: CardInt[][] = []
  if (need === 0) sets.push([])
  else if (need === 1 && runouts >= remaining.length) for (const c of remaining) sets.push([c])
  else {
    const pool = [...remaining]
    for (let r = 0; r < runouts; r++) {
      const drawn: CardInt[] = []
      for (let i = 0; i < need; i++) {
        const j = i + Math.floor(rng() * (pool.length - i))
        const t = pool[i]
        pool[i] = pool[j]
        pool[j] = t
        drawn.push(pool[i])
      }
      sets.push(drawn)
    }
  }

  const outcomes = new Float32Array(sets.length * COMBO_COUNT).fill(-1)
  const cards = new Array<number>(7).fill(0)
  const full = [...board]
  for (let r = 0; r < sets.length; r++) {
    const set = sets[r]
    const taken = deadMaskOf(set)
    const finalBoard = [...full, ...set]
    cards[0] = myHole[0]
    cards[1] = myHole[1]
    for (let i = 0; i < 5; i++) cards[2 + i] = finalBoard[i]
    const mine = evaluateHand(cards)
    for (let c = 0; c < COMBO_COUNT; c++) {
      if (!active[c]) continue
      const a = COMBO_A[c]
      const b = COMBO_B[c]
      if (taken[a] || taken[b]) continue
      cards[0] = a
      cards[1] = b
      const theirs = evaluateHand(cards)
      outcomes[r * COMBO_COUNT + c] = mine > theirs ? 1 : mine === theirs ? 0.5 : 0
    }
  }
  return { runs: sets.length, outcomes }
}

/** Weighted equity (ties count half); 0.5 when the range is empty. */
export function equityFromTable(table: RunoutTable, weights: Float64Array): number {
  let num = 0
  let den = 0
  for (let r = 0; r < table.runs; r++) {
    const base = r * COMBO_COUNT
    for (let c = 0; c < COMBO_COUNT; c++) {
      const o = table.outcomes[base + c]
      if (o < 0) continue
      const w = weights[c]
      num += w * o
      den += w
    }
  }
  return den > 0 ? num / den : 0.5
}

export interface ActionEv {
  action: string
  ev: number
}

/**
 * One-step EVs for the exploiter at state `s`, as final chip deltas from the
 * start of the hand (contributions include the blinds). `weights` must already
 * reflect every opponent action so far.
 */
export function exploiterEvs(
  game: Game<HoldemState>,
  policy: Policy,
  s: HoldemState,
  me: number,
  weights: Float64Array,
  runouts: number,
  rng: Rng,
): ActionEv[] {
  const opp = 1 - me
  const myHole = s.hole[me]
  const dead = deadMaskOf([...myHole, ...s.board])
  const w = new Float64Array(COMBO_COUNT)
  const active = new Uint8Array(COMBO_COUNT)
  for (let c = 0; c < COMBO_COUNT; c++) {
    if (weights[c] > 0 && !dead[COMBO_A[c]] && !dead[COMBO_B[c]]) {
      w[c] = weights[c]
      active[c] = 1
    }
  }
  const table = buildRunoutTable(myHole, s.board, runouts, active, rng)
  const baseEq = equityFromTable(table, w)
  const mine = s.contributions[me]
  const theirs = s.contributions[opp]

  const evs: ActionEv[] = []
  const seen = new Map<number, number>()
  for (const action of game.legalActions(s)) {
    if (action === 'f') {
      evs.push({ action, ev: -mine })
    } else if (action === 'k') {
      evs.push({ action, ev: (2 * baseEq - 1) * mine })
    } else if (action === 'c') {
      evs.push({ action, ev: (2 * baseEq - 1) * theirs })
    } else {
      const s2 = game.apply(s, action)
      const target = s2.contributions[me]
      const dup = seen.get(target)
      if (dup !== undefined) {
        evs.push({ action, ev: dup })
        continue
      }
      let ev: number
      if (game.actor(s2) === opp && s2.street === s.street && !game.isTerminal(s2)) {
        const legal2 = game.legalActions(s2)
        const cont = new Float64Array(COMBO_COUNT)
        let total = 0
        let folding = 0
        for (let c = 0; c < COMBO_COUNT; c++) {
          if (!active[c]) continue
          const key = game.infoSet(stateWithHole(s2, opp, me, myHole, COMBO_A[c], COMBO_B[c]))
          const p = policy.probs(key, legal2.length)
          const pFold = p ? p[0] : 1 / legal2.length
          total += w[c]
          folding += w[c] * pFold
          cont[c] = w[c] * (1 - pFold)
        }
        const foldProb = total > 0 ? folding / total : 0
        const eq = equityFromTable(table, cont)
        ev = foldProb * theirs + (1 - foldProb) * (2 * eq - 1) * target
      } else {
        // The raise used the last chips, so it is a call in effect.
        ev = (2 * baseEq - 1) * target
      }
      seen.set(target, ev)
      evs.push({ action, ev })
    }
  }
  return evs
}

function mix(seed: number, i: number): number {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

/** Nine distinct cards: two holes, five board, from a seeded partial shuffle. */
function dealFor(seed: number): number[] {
  const rng = createRng(seed)
  const deck = Array.from({ length: DECK_SIZE }, (_, i) => i)
  for (let i = 0; i < 9; i++) {
    const j = i + Math.floor(rng() * (DECK_SIZE - i))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck.slice(0, 9)
}

function chanceAction(s: HoldemState, deal: number[]): string {
  if (s.hole.length < 2) return `${deal[2 * s.hole.length]},${deal[2 * s.hole.length + 1]}`
  const need = BOARD_SIZE[s.street] - s.board.length
  if (need > 0) return deal.slice(4 + s.board.length, 4 + s.board.length + need).join(',')
  return ''
}

interface Counters {
  missing: number
  lookups: number
}

function playGame(
  game: Game<HoldemState>,
  policy: Policy,
  me: number,
  deal: number[],
  bpRng: Rng,
  eqRng: Rng,
  runouts: number,
  counters: Counters,
): number {
  const opp = 1 - me
  let s = game.root()
  const weights = new Float64Array(COMBO_COUNT).fill(1)
  const pending: OppDecision[] = []

  while (!game.isTerminal(s)) {
    const actor = game.actor(s)
    if (actor === CHANCE) {
      s = game.apply(s, chanceAction(s, deal))
      continue
    }
    const legal = game.legalActions(s)
    if (actor === opp) {
      const key = game.infoSet(s)
      counters.lookups++
      const p = policy.probs(key, legal.length)
      let index: number
      if (!p) {
        counters.missing++
        index = Math.min(legal.length - 1, Math.floor(bpRng() * legal.length))
      } else {
        const u = bpRng()
        let acc = 0
        index = legal.length - 1
        for (let i = 0; i < p.length; i++) {
          acc += p[i]
          if (u < acc) {
            index = i
            break
          }
        }
      }
      pending.push({ state: s, index })
      s = game.apply(s, legal[index])
      continue
    }

    // Exploiter.
    let action: string
    if (s.street === 0) {
      action = legal.includes('k') ? 'k' : 'c'
    } else {
      for (const d of pending) updateWeights(game, policy, weights, d, opp, s.hole[me], s.board)
      pending.length = 0
      const evs = exploiterEvs(game, policy, s, me, weights, runouts, eqRng)
      let best = evs[0]
      for (const e of evs) if (e.ev > best.ev) best = e
      action = best.action
    }
    s = game.apply(s, action)
  }
  const u = game.utility(s)
  return me === 0 ? u : -u
}

export function lbr(file: BlueprintFile, opts: LbrOptions): LbrResult {
  const runouts = opts.runouts ?? 32
  const game = abstractHoldem(file.options)
  const policy = new Policy(file)
  const counters: Counters = { missing: 0, lookups: 0 }

  let sum = 0
  let sumSq = 0
  for (let i = 0; i < opts.hands; i++) {
    const dealSeed = mix(opts.seed, i)
    const deal = dealFor(dealSeed)
    let pair = 0
    for (const me of [0, 1]) {
      const bpRng = createRng(mix(dealSeed, 100 + me))
      const eqRng = createRng(mix(dealSeed, 200 + me))
      pair += playGame(game, policy, me, deal, bpRng, eqRng, runouts, counters)
    }
    const perHand = pair / 2
    sum += perHand
    sumSq += perHand * perHand
  }
  const n = opts.hands
  const mean = sum / n
  const variance = n > 1 ? Math.max(0, (sumSq - n * mean * mean) / (n - 1)) : 0
  return {
    bb100: mean * 100,
    se: (Math.sqrt(variance) / Math.sqrt(n)) * 100,
    hands: n,
    missingKeys: counters.missing,
    lookups: counters.lookups,
  }
}

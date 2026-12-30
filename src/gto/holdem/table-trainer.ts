import { classOf, comboId } from '../../math/combos'
import { evaluate7 } from '../../poker/fast/eval7'
import { createRng, type Rng } from '../../utils/random'
import {
  CALL, FOLD, KEYS, PREFLOP, RIVER, SEAT, SLOTS,
  postflopKey, preflopKey, slotTargets, tableBuckets, type Options, type PostflopSpot, type PreflopSpot,
} from './table-abstraction'

/**
 * Trains the table blueprint offline: three to six players, whole hands, any
 * stack depth, by external-sampling Monte Carlo CFR with linear weighting —
 * the method Pluribus used for its blueprint, over a much smaller set of
 * situations (table-abstraction.ts). With more than two players this has no
 * equilibrium guarantee; what it gives is a strategy that has played itself
 * tens of millions of times and stopped finding better answers.
 *
 * Several workers share one set of tables and write to it without locks. A
 * lost update now and then costs less than waiting would.
 */

/** Flop, turn and river buckets of every hand, for many finished boards. */
export interface BoardPool {
  boards: Uint8Array
  buckets: Uint8Array
  count: number
}
export const BOARD_BYTES = 3 * 1326

export function fillBoard(pool: BoardPool, index: number, rng: Rng): void {
  const deck = Array.from({ length: 52 }, (_, i) => i)
  for (let i = 0; i < 5; i++) {
    const j = i + Math.floor(rng() * (52 - i))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const board = deck.slice(0, 5)
  pool.boards.set(board, index * 5)
  for (let street = 0; street < 3; street++) {
    pool.buckets.set(tableBuckets(board.slice(0, 3 + street)), index * BOARD_BYTES + street * 1326)
  }
}

export interface Tables {
  regret: Float32Array
  average: Float32Array
}

// The state of a hand is one flat row of numbers, copied for each action tried.
const N = 6
const STACK = 0
const BET = N
const TOTAL = 2 * N
const FOLDED = 3 * N
const TO_ACT = 4 * N
const S = 5 * N
const [LEVEL, RAISES, RAISER, LEAD, STREETS_BET, PRE_RAISES, CALLERS, STREET, ACTOR, POT, LIVE] = Array.from({ length: 11 }, (_, i) => S + i)
const RAISED = S + 11
const SIZE = RAISED + N
const MAX_PLIES = 200
/** Share of training hands in which players may limp in. */
const LIMPING = 0.3
/** Share in which they may bet one and a half pots after the flop. */
const OVERBETS = 0.3

export class TableTrainer {
  /** Hands learned from, counted once per seat. */
  traversals = 0
  private rng: Rng
  private rows = Array.from({ length: MAX_PLIES }, () => new Float64Array(SIZE))
  private targets = Array.from({ length: MAX_PLIES }, () => new Float64Array(SLOTS))
  private mixes = Array.from({ length: MAX_PLIES }, () => new Float64Array(SLOTS))
  private values = Array.from({ length: MAX_PLIES }, () => new Float64Array(SLOTS))
  private n = 6
  private hero = 0
  private hand = new Int32Array(N)
  private strength = new Float64Array(N)
  private bucket = new Uint8Array(N * 4)
  private deck = Uint8Array.from({ length: 52 }, (_, i) => i)
  private options: Options = { street: 0, level: 0, committed: 0, stack: 0, opponentMax: 0, pot: 0, raises: 0, callers: 0, bigBlind: 1, outOfPosition: false, smallBlind: false, limping: false, overbets: false }
  private pre: PreflopSpot = { seat: 0, raises: 0, callers: 0, raiser: -1, raisedBefore: false, level: 1, depth: 100 }
  private post: PostflopSpot = { street: 1, opponents: 1, behind: false, raises: 0, toCall: 0, pot: 0, behindStack: 0, lead: 'none', streetsBet: 0, preflopRaises: 0 }
  private pool: BoardPool
  private tables: Tables

  constructor(pool: BoardPool, tables: Tables, seed: number) {
    this.pool = pool
    this.tables = tables
    this.rng = createRng(seed)
  }

  /** Deals one hand and learns from it once for every seat. */
  iterate(): void {
    const { rng } = this
    const n = (this.n = rng() < 0.62 ? 6 : 3 + Math.floor(rng() * 3))
    const row = this.rows[0].fill(0)
    // Mostly the depths the game is played at: 100 big blinds, and every depth a tournament passes through.
    const depth = rng() < 0.45 ? 75 + rng() * 60 : 6 * Math.exp(rng() * Math.log(220 / 6))
    // Limping in is a losing habit the solved players drop, but people do it,
    // so in some hands it is allowed: that is where limped pots are learned.
    this.options.limping = rng() < LIMPING
    // The solved players rarely need a bet over the pot, but people make them:
    // in some hands it is allowed, so that there is an answer to one.
    this.options.overbets = rng() < OVERBETS
    const uneven = rng() < 0.35
    for (let i = 0; i < n; i++) row[STACK + i] = uneven ? Math.max(3, depth * Math.exp((rng() - 0.5) * 1.6)) : depth
    for (let i = 0; i < n; i++) row[TO_ACT + i] = 1
    for (const [seat, blind] of [[0, 0.5], [1, 1]] as const) {
      row[STACK + seat] -= blind
      row[BET + seat] = blind
      row[TOTAL + seat] = blind
    }
    row[LEVEL] = 1
    row[POT] = 1.5
    row[LIVE] = n
    row[RAISER] = -1
    row[LEAD] = -1
    row[ACTOR] = n > 2 ? 2 : 0

    const index = Math.floor(rng() * this.pool.count)
    const board = this.pool.boards.subarray(index * 5, index * 5 + 5)
    const { deck } = this
    let dealt = 0
    while (dealt < 2 * n) {
      const j = dealt + Math.floor(rng() * (52 - dealt))
      const card = deck[j]
      deck[j] = deck[dealt]
      deck[dealt] = card
      if (board.includes(card)) continue
      dealt++
    }
    for (let i = 0; i < n; i++) {
      const a = deck[2 * i]
      const b = deck[2 * i + 1]
      const id = comboId(a, b)
      this.hand[i] = classOf(a, b)
      this.strength[i] = evaluate7(a, b, board[0], board[1], board[2], board[3], board[4])
      for (let s = 0; s < 3; s++) this.bucket[i * 4 + 1 + s] = this.pool.buckets[index * BOARD_BYTES + s * 1326 + id]
    }
    for (let hero = 0; hero < n; hero++) {
      this.hero = hero
      this.walk(0)
      this.traversals++
    }
  }

  private seatOf(i: number): number {
    if (i === 0) return SEAT.SB
    if (i === 1) return SEAT.BB
    return Math.min(SEAT.BTN + (this.n - 1 - i), SEAT.EARLY)
  }

  /** The situation of the player to act, and the bets open to them (into this ply's targets). */
  private look(row: Float64Array, targets: Float64Array): number {
    const { n } = this
    const me = row[ACTOR]
    const street = row[STREET]
    let most = 0
    let deepest = 0
    let behind = false
    for (let i = 0; i < n; i++) {
      if (i === me || row[FOLDED + i]) continue
      most = Math.max(most, row[STACK + i] + row[BET + i])
      deepest = Math.max(deepest, row[STACK + i])
      if (row[TO_ACT + i] && row[STACK + i] > 0) behind = true
    }
    const o = this.options
    o.street = street
    o.level = row[LEVEL]
    o.committed = row[BET + me]
    o.stack = row[STACK + me]
    o.opponentMax = most
    o.pot = row[POT]
    o.raises = row[RAISES]
    o.callers = row[CALLERS]
    o.smallBlind = me === 0
    o.outOfPosition = me < row[RAISER]
    slotTargets(o, targets)
    const toCall = Math.min(o.level - o.committed, o.stack)
    if (street === PREFLOP) {
      const p = this.pre
      p.seat = this.seatOf(me)
      p.raises = o.raises
      p.callers = o.callers
      p.raiser = row[RAISER] < 0 ? -1 : this.seatOf(row[RAISER])
      p.raisedBefore = row[RAISED + me] > 0
      p.level = o.level
      p.depth = Math.min(o.stack + o.committed, most)
      return preflopKey(p, this.hand[me])
    }
    const q = this.post
    q.street = street
    q.opponents = row[LIVE] - 1
    q.behind = behind
    q.raises = o.raises
    q.toCall = toCall
    q.pot = o.pot
    q.behindStack = Math.min(o.stack, toCall + deepest)
    q.lead = row[LEAD] < 0 ? 'none' : row[LEAD] === me ? 'me' : 'other'
    q.streetsBet = row[STREETS_BET]
    q.preflopRaises = row[PRE_RAISES]
    return postflopKey(q, this.bucket[me * 4 + street])
  }

  private walk(ply: number): number {
    const row = this.rows[ply]
    const { hero, rng } = this
    if (row[FOLDED + hero]) return -row[TOTAL + hero]
    if (row[LIVE] === 1) return row[POT] - row[TOTAL + hero]
    if (row[ACTOR] < 0) return this.showdown(row)

    const targets = this.targets[ply]
    const base = this.look(row, targets) * SLOTS
    const { regret, average } = this.tables
    const mix = this.mixes[ply]
    let sum = 0
    let open = 0
    for (let a = 0; a < SLOTS; a++) {
      if (targets[a] > 0) {
        open++
        sum += mix[a] = Math.max(regret[base + a], 0)
      } else mix[a] = 0
    }
    if (sum > 0) for (let a = 0; a < SLOTS; a++) mix[a] /= sum
    else for (let a = 0; a < SLOTS; a++) mix[a] = targets[a] > 0 ? 1 / open : 0

    if (row[ACTOR] !== hero) {
      for (let a = 0; a < SLOTS; a++) if (mix[a] > 0) average[base + a] += mix[a]
      let roll = rng()
      let pick = CALL
      for (let a = 0; a < SLOTS; a++) {
        if (mix[a] === 0) continue
        pick = a
        roll -= mix[a]
        if (roll < 0) break
      }
      this.apply(row, this.rows[ply + 1], pick, targets[pick])
      return this.walk(ply + 1)
    }

    const values = this.values[ply]
    let value = 0
    for (let a = 0; a < SLOTS; a++) {
      if (targets[a] === 0) continue
      this.apply(row, this.rows[ply + 1], a, targets[a])
      values[a] = this.walk(ply + 1)
      value += mix[a] * values[a]
    }
    for (let a = 0; a < SLOTS; a++) if (targets[a] > 0) regret[base + a] += values[a] - value
    return value
  }

  private apply(from: Float64Array, to: Float64Array, slot: number, target: number): void {
    to.set(from)
    const { n } = this
    const me = from[ACTOR]
    to[TO_ACT + me] = 0
    if (slot === FOLD) {
      to[FOLDED + me] = 1
      to[LIVE]--
      if (to[LIVE] === 1) return
    } else {
      const goal = slot === CALL ? from[LEVEL] : target
      const paid = Math.min(goal - from[BET + me], from[STACK + me])
      to[STACK + me] -= paid
      to[BET + me] += paid
      to[TOTAL + me] += paid
      to[POT] += paid
      if (to[STACK + me] < 1e-9) to[STACK + me] = 0
      if (to[BET + me] > from[LEVEL] + 1e-9) {
        to[LEVEL] = to[BET + me]
        to[RAISES]++
        to[RAISER] = me
        to[RAISED + me] = 1
        to[CALLERS] = 0
        for (let i = 0; i < n; i++) if (i !== me && !to[FOLDED + i] && to[STACK + i] > 0) to[TO_ACT + i] = 1
      } else if (paid > 0) to[CALLERS]++
    }
    for (let step = 1; step < n; step++) {
      const i = (me + step) % n
      if (to[TO_ACT + i] && !to[FOLDED + i] && to[STACK + i] > 0) {
        // Everyone else is all-in and this player has matched it: nothing to decide.
        if (to[BET + i] >= to[LEVEL] && this.others(to, i) === 0) break
        to[ACTOR] = i
        return
      }
    }
    this.nextStreet(to)
  }

  /** Live opponents of `i` who still have chips. */
  private others(row: Float64Array, i: number): number {
    let count = 0
    for (let j = 0; j < this.n; j++) if (j !== i && !row[FOLDED + j] && row[STACK + j] > 0) count++
    return count
  }

  private nextStreet(row: Float64Array): void {
    const { n } = this
    let able = 0
    let first = -1
    for (let i = 0; i < n; i++) {
      row[BET + i] = 0
      const can = !row[FOLDED + i] && row[STACK + i] > 0
      row[TO_ACT + i] = can ? 1 : 0
      if (can) {
        able++
        if (first < 0) first = i
      }
    }
    if (row[STREET] === RIVER || able < 2) {
      row[ACTOR] = -1
      return
    }
    if (row[RAISER] >= 0) row[LEAD] = row[RAISER]
    if (row[STREET] === PREFLOP) row[PRE_RAISES] = row[RAISES]
    else if (row[RAISES] > 0) row[STREETS_BET]++
    row[LEVEL] = 0
    row[RAISES] = 0
    row[RAISER] = -1
    row[CALLERS] = 0
    row[STREET]++
    row[ACTOR] = first
  }

  /** What the hero wins or loses, side pots included. */
  private showdown(row: Float64Array): number {
    const { n, hero, strength } = this
    const mine = row[TOTAL + hero]
    let won = 0
    let floor = 0
    // One layer of the pot per distinct amount put in, up to the hero's own.
    while (floor < mine - 1e-9) {
      let ceiling = mine
      for (let i = 0; i < n; i++) {
        const t = row[TOTAL + i]
        if (!row[FOLDED + i] && t > floor + 1e-9 && t < ceiling) ceiling = t
      }
      let layer = 0
      let ties = 1
      let best = true
      for (let i = 0; i < n; i++) {
        const t = row[TOTAL + i]
        layer += Math.max(0, Math.min(t, ceiling) - floor)
        if (i === hero || row[FOLDED + i] || t < ceiling - 1e-9) continue
        if (strength[i] > strength[hero]) best = false
        else if (strength[i] === strength[hero]) ties++
      }
      if (best) won += layer / ties
      floor = ceiling
    }
    return won - mine
  }
}

export function newTables(shared: boolean): Tables {
  const bytes = KEYS * SLOTS * 4
  const make = () => new Float32Array(shared ? new SharedArrayBuffer(bytes) : new ArrayBuffer(bytes))
  return { regret: make(), average: make() }
}


import type { CardInt } from '../../poker/fast/cards'
import { evaluate7 } from '../../poker/fast/eval7'
import { COMBO_A, COMBO_B, COMBO_COUNT, comboId } from '../../math/combos'

/**
 * How the table blueprint (3 to 6 dealt in) sees a hand: which of a few
 * hundred thousand situations a real spot counts as, and what can be done
 * there. The trainer (table-trainer.ts) and the bots (table-blueprint.ts)
 * both go through this file, so what was learned is what gets looked up.
 *
 * A situation is described by what it is, not by the exact betting that led
 * to it. That forgets things a player would remember, and it is what lets
 * the table answer any spot at all: limped pots, four-way pots, odd sizes.
 */

export const PREFLOP = 0
export const FLOP = 1
export const TURN = 2
export const RIVER = 3

/** The five things a player can do; which are open depends on the spot. */
export const FOLD = 0
export const CALL = 1
export const SMALL = 2
export const BIG = 3
export const JAM = 4
export const SLOTS = 5

// ---------- cards ----------

/**
 * Hands are ranked against every other hand on the same board and cut into
 * bands, narrow at the top: with several players in, the gap between the best
 * 1% and the best 5% decides whole stacks.
 */
const DRAWING_BANDS = [0.01, 0.025, 0.05, 0.09, 0.14, 0.2, 0.28, 0.38, 0.5, 0.65, 0.82, 1]
const RIVER_BANDS = [0.005, 0.015, 0.03, 0.06, 0.1, 0.15, 0.21, 0.28, 0.36, 0.45, 0.55, 0.68, 0.82, 1]

/** Before the river each band splits in two: hands that are good already, and hands that need to improve. */
export const DRAWING_BUCKETS = DRAWING_BANDS.length * 2
export const RIVER_BUCKETS = RIVER_BANDS.length

/**
 * A hand is a draw when it ends up great (beating this share of hands) on a
 * fair part of the run-outs, and is nothing much on the others.
 */
const GREAT = 0.88
const DRAW_CHANCE = { flop: 0.2, turn: 0.15, most: 0.75 }
const NOTHING_MUCH = 0.7
/** Run-outs looked at from the flop. */
const FLOP_RUNOUTS = 90

export const NOT_LIVE = 255

const bandOf = (fromTop: number, bands: number[]) => {
  let i = 0
  while (i < bands.length - 1 && fromTop > bands[i]) i++
  return i
}

const scores = new Float64Array(COMBO_COUNT)
const order = new Float64Array(COMBO_COUNT)

/** For each live hand, the share of live hands it beats (ties count half). `values` higher is better. */
function shareBeaten(values: Float64Array, live: Int16Array, out: Float32Array): void {
  const n = live.length
  // Value and hand packed in one number, so a plain numeric sort carries the hand along.
  for (let i = 0; i < n; i++) order[i] = values[live[i]] * COMBO_COUNT + live[i]
  const sorted = order.subarray(0, n).sort()
  let start = 0
  while (start < n) {
    const value = Math.floor(sorted[start] / COMBO_COUNT)
    let end = start + 1
    while (end < n && Math.floor(sorted[end] / COMBO_COUNT) === value) end++
    const share = (start + end) / 2 / n
    for (let i = start; i < end; i++) out[sorted[i] - value * COMBO_COUNT] = share
    start = end
  }
}

function liveHands(board: CardInt[]): Int16Array {
  const live = new Int16Array(COMBO_COUNT)
  let n = 0
  for (let id = 0; id < COMBO_COUNT; id++) {
    if (!board.includes(COMBO_A[id]) && !board.includes(COMBO_B[id])) live[n++] = id
  }
  return live.subarray(0, n)
}

/** Every way to finish the board from the turn; an even, repeatable spread of them from the flop. */
function runouts(board: CardInt[]): [CardInt, CardInt | -1][] {
  const rest: CardInt[] = []
  for (let c = 0; c < 52; c++) if (!board.includes(c)) rest.push(c)
  if (board.length === 4) return rest.map((c) => [c, -1])
  // Stepping through the deck by coprime strides visits each card about equally often.
  const out: [CardInt, CardInt][] = []
  for (let i = 0; i < FLOP_RUNOUTS; i++) {
    const a = i % rest.length
    const b = (a + 1 + ((i * 17 + Math.floor(i / rest.length) * 5) % (rest.length - 1))) % rest.length
    out.push([rest[a], rest[b]])
  }
  return out
}

/** The bucket of every hand on a board, indexed by comboId; NOT_LIVE where a card is on the board. */
export function tableBuckets(board: CardInt[]): Uint8Array {
  const buckets = new Uint8Array(COMBO_COUNT).fill(NOT_LIVE)
  const live = liveHands(board)
  const share = new Float32Array(COMBO_COUNT)
  if (board.length === 5) {
    for (const id of live) scores[id] = evaluate7(COMBO_A[id], COMBO_B[id], board[0], board[1], board[2], board[3], board[4])
    shareBeaten(scores, live, share)
    for (const id of live) buckets[id] = bandOf(1 - share[id], RIVER_BANDS)
    return buckets
  }

  const squares = new Float64Array(COMBO_COUNT)
  const great = new Float64Array(COMBO_COUNT)
  const otherwise = new Float64Array(COMBO_COUNT)
  const seen = new Float64Array(COMBO_COUNT)
  for (const [t, r] of runouts(board)) {
    const five = r === -1 ? [...board, t] : [...board, t, r]
    const alive = live.filter((id) => COMBO_A[id] !== t && COMBO_B[id] !== t && COMBO_A[id] !== r && COMBO_B[id] !== r)
    for (const id of alive) scores[id] = evaluate7(COMBO_A[id], COMBO_B[id], five[0], five[1], five[2], five[3], five[4])
    shareBeaten(scores, alive, share)
    for (const id of alive) {
      const s = share[id]
      squares[id] += s * s
      if (s >= GREAT) great[id]++
      else otherwise[id] += s
      seen[id]++
    }
  }
  // The average of the square is the chance of beating two random hands, so it
  // already favours hands that get very good over hands that stay fair.
  for (const id of live) scores[id] = Math.round((1e6 * squares[id]) / Math.max(seen[id], 1))
  shareBeaten(scores, live, share)
  const least = board.length === 3 ? DRAW_CHANCE.flop : DRAW_CHANCE.turn
  for (const id of live) {
    const chance = great[id] / Math.max(seen[id], 1)
    const rest = otherwise[id] / Math.max(seen[id] - great[id], 1)
    const draw = chance >= least && chance <= DRAW_CHANCE.most && rest < NOTHING_MUCH ? 1 : 0
    buckets[id] = bandOf(1 - share[id], DRAWING_BANDS) * 2 + draw
  }
  return buckets
}

/** One hand's bucket. */
export function tableBucket(hole: readonly CardInt[], board: CardInt[]): number {
  const name = board.join()
  if (name !== lastBoard) {
    lastBuckets = tableBuckets(board)
    lastBoard = name
  }
  return lastBuckets[comboId(hole[0], hole[1])]
}
/** Everyone at the table looks at the same board, so one is worth remembering. */
let lastBoard = ''
let lastBuckets: Uint8Array = new Uint8Array(0)

// ---------- situations ----------

/** Seats by position, tightest last. Seven or more dealt in: every seat before the hijack is EARLY. */
export const SEAT = { BB: 0, SB: 1, BTN: 2, CO: 3, HJ: 4, EARLY: 5 } as const

export interface PreflopSpot {
  /** SEAT of the player to act. */
  seat: number
  raises: number
  /** Limpers before a raise; callers since the last one. */
  callers: number
  /** SEAT of the last raiser, or -1. */
  raiser: number
  /** Whether the player to act has already raised this hand. */
  raisedBefore: boolean
  /** The bet to match, in big blinds. */
  level: number
  /** What the player can lose, starting the hand: the smaller of their stack and the deepest opponent's, in big blinds. */
  depth: number
}

export interface PostflopSpot {
  street: number
  /** Opponents still in the hand, all-in ones included. */
  opponents: number
  /** Whether somebody still acts after this player if they check or call. */
  behind: boolean
  /** Bets and raises on this street. */
  raises: number
  toCall: number
  /** Everything in the middle, this street's bets included. */
  pot: number
  /** Chips that can still go in: the smaller of the player's stack and the deepest live opponent's. */
  behindStack: number
  /** Who bet or raised last on an earlier street. */
  lead: 'me' | 'other' | 'none'
  /** Postflop streets before this one that saw a bet. */
  streetsBet: number
  preflopRaises: number
}

const CLASSES = 169
const PREFLOP_CONTEXTS = 6 * 27 * 5
const PREFLOP_KEYS = PREFLOP_CONTEXTS * CLASSES
const COMMON = 3 * 2 * 6 * 5 * 3
const FLOP_KEYS = DRAWING_BUCKETS * COMMON * 3
const TURN_KEYS = DRAWING_BUCKETS * COMMON * 4
const RIVER_KEYS = RIVER_BUCKETS * COMMON * 6

export const KEYS = PREFLOP_KEYS + FLOP_KEYS + TURN_KEYS + RIVER_KEYS
/** Where each street's keys start. */
export const STREET_START = [0, PREFLOP_KEYS, PREFLOP_KEYS + FLOP_KEYS, PREFLOP_KEYS + FLOP_KEYS + TURN_KEYS]

const cut = (x: number, limits: readonly number[]) => {
  let i = 0
  while (i < limits.length && x > limits[i]) i++
  return i
}
const DEPTHS = [13, 26, 52, 140]
const STACK_TO_POT = [0.6, 1.5, 3.5, 9]

/** `hand` is the class of the two cards (math/combos.ts). */
export function preflopKey(spot: PreflopSpot, hand: number): number {
  const { raises, callers } = spot
  let shape: number
  if (raises === 0) shape = Math.min(callers, 2)
  else if (raises === 1) {
    const from = spot.raiser <= SEAT.SB ? 0 : spot.raiser <= SEAT.CO ? 1 : 2
    shape = 3 + from * 4 + Math.min(callers, 1) * 2 + (spot.level > 4.2 ? 1 : 0)
  } else if (raises === 2) {
    shape = 15 + (spot.raisedBefore ? 4 : 0) + Math.min(callers, 1) * 2 + (spot.level / spot.depth > 0.2 ? 1 : 0)
  } else shape = 23 + (spot.raisedBefore ? 2 : 0) + (spot.level / spot.depth > 0.5 ? 1 : 0)
  return ((spot.seat * 27 + shape) * 5 + cut(spot.depth, DEPTHS)) * CLASSES + hand
}

/** `bucket` is the hand's tableBucket on this board. */
export function postflopKey(spot: PostflopSpot, bucket: number): number {
  const price = spot.toCall / (spot.pot + spot.toCall)
  const facing = spot.toCall <= 0 ? 0 : spot.raises <= 1 ? 1 + cut(price, [0.23, 0.345]) : price <= 0.3 ? 4 : 5
  const mine = spot.lead === 'me' ? 0 : 1
  let story: number
  let stories: number
  let buckets = DRAWING_BUCKETS
  if (spot.street === FLOP) {
    stories = 3
    story = spot.lead === 'none' ? 2 : mine
  } else if (spot.street === TURN) {
    stories = 4
    story = mine * 2 + Math.min(spot.streetsBet, 1)
  } else {
    stories = 6
    buckets = RIVER_BUCKETS
    story = mine * 3 + Math.min(spot.streetsBet, 2)
  }
  let key = Math.min(spot.opponents, 3) - 1
  key = key * 2 + (spot.behind ? 1 : 0)
  key = key * 6 + facing
  key = key * 5 + cut(spot.behindStack / (spot.pot + spot.toCall), STACK_TO_POT)
  key = key * 3 + Math.min(spot.preflopRaises, 2)
  key = key * stories + story
  return STREET_START[spot.street] + key * buckets + bucket
}

// ---------- what can be done ----------

export interface Options {
  street: number
  /** The bet to match this street, the player's own part of it, and their chips behind. */
  level: number
  committed: number
  stack: number
  /** Most any live opponent could put in this street, their bet included. */
  opponentMax: number
  pot: number
  raises: number
  callers: number
  bigBlind: number
  /** Preflop only: whether the player acts before the flop's last raiser from here on. */
  outOfPosition: boolean
  smallBlind: boolean
  /** Whether the first player in may limp. The table's own players don't; training has some who do. */
  limping: boolean
  /** Whether a bet of one and a half pots is on the menu after the flop (in the all-in slot, when all-in is out of reach). */
  overbets: boolean
}

export const MAX_BETS = { preflop: 4, postflop: 3 }
/** A bet that would leave less than this share of the stack behind is an all-in. */
const COMMITTED = 0.6
/** All-in is on the menu when the chips that can go in are at most this many pots. */
const JAM_POTS = 2.2
const OVERBET = 1.5

/**
 * An all-in for more than this many pots risks far more than it can win, and
 * only better hands call it. Where a solve still puts weight on one and has
 * an ordinary raise as well, the bots make the raise. Not for a short stack:
 * moving all in with twelve big blinds is how those are played.
 */
const ABSURD_POTS = 4
const SHORT_STACK = 20

/** Whether all in for `shove` more chips is out of proportion to `pot`, the pot once the bet is matched. */
export function absurdShove(shove: number, pot: number, bigBlind: number): boolean {
  return shove > ABSURD_POTS * pot && shove > SHORT_STACK * bigBlind
}

/**
 * The bet each slot makes, as the total for the street; 0 where the slot is
 * closed. FOLD and CALL carry 1 when open. Written into `out` to keep the
 * trainer free of allocation.
 */
export function slotTargets(o: Options, out: Float64Array): void {
  const toCall = Math.max(o.level - o.committed, 0)
  out.fill(0)
  out[CALL] = 1
  if (toCall > 0) out[FOLD] = 1
  const preflop = o.street === PREFLOP
  if (preflop && o.raises === 0 && o.callers === 0 && toCall > 0 && !o.smallBlind && !o.limping) out[CALL] = 0
  const most = o.committed + o.stack
  // Nobody left to call a raise, or no chips to make one with.
  if (o.stack <= toCall || o.opponentMax <= o.level) {
    out[CALL] = 1
    return
  }
  if (o.raises >= (preflop ? MAX_BETS.preflop : MAX_BETS.postflop)) return
  const reach = Math.min(most, o.opponentMax)
  const afterCall = o.pot + toCall

  if (preflop) {
    const opening = o.raises === 0
    const base = opening
      ? ((o.smallBlind ? 3 : 2.5) + (o.callers > 0 ? 0.5 : 0) + o.callers) * o.bigBlind
      : o.raises === 1
        ? (o.outOfPosition ? 4 : 3) * o.level + o.callers * o.level
        : 2.3 * o.level + o.callers * o.level * 0.5
    if (base < COMMITTED * reach) out[BIG] = base
    if (out[BIG] === 0 || reach <= 16 * o.bigBlind || (o.raises === 1 && reach <= 40 * o.bigBlind) || (o.raises >= 2 && reach <= 130 * o.bigBlind)) {
      out[JAM] = most
    }
    return
  }
  const room = reach - o.committed - toCall
  if (o.raises === 0) {
    if (afterCall / 3 < COMMITTED * room) out[SMALL] = o.level + afterCall / 3
    if (afterCall * 0.75 < COMMITTED * room) out[BIG] = o.level + afterCall * 0.75
  } else if (afterCall * 0.65 < COMMITTED * room) out[BIG] = o.level + afterCall * 0.65
  if (out[BIG] === 0 || room <= JAM_POTS * afterCall) out[JAM] = most
  else if (o.overbets && o.raises === 0) out[JAM] = o.level + OVERBET * afterCall
}

import type { WeightedAction } from '../../ai/agent'
import type { AIObservation } from '../../ai/observation'
import { classOf } from '../../math/combos'
import { toCardInts, type CardInt } from '../../poker/fast/cards'
import type { PokerAction, Street } from '../../poker/game-state'
import { preflopSeatOrder } from '../../poker/position'
import {
  BIG, CALL, FOLD, JAM, KEYS, PREFLOP, SEAT, SLOTS,
  absurdShove, postflopKey, preflopKey, slotTargets, tableBucket, type Options,
} from './table-abstraction'

/**
 * Plays the table blueprint (table-trainer.ts) at a real table: what a
 * studied player does in any hand that began with three or more players,
 * on every street, limped pots and crowded flops included.
 *
 * Nothing is replayed through a tree. A spot is described by what is on the
 * table now (the price, the pot, the chips left, how many are still in, who
 * has been betting), so every real spot has a row whatever sizes led to it.
 *
 * Two limits. Antes are not in the training, so where there are some it plays
 * a little too tight. And seven to ten players were not trained: the extra
 * seats play as the earliest of six, which beats having no answer.
 */

export interface TableFile {
  version: 1
  /** Base64 of four bits per slot, SLOTS slots per situation; all zeros where training never went. */
  rows: string
  trained: Record<string, number>
}

const LEVELS = 15

/** Quantises the summed strategy into the shipped file. */
export function packTable(average: Float32Array, trained: Record<string, number>): TableFile {
  const bytes = new Uint8Array(Math.ceil((KEYS * SLOTS) / 2))
  for (let key = 0; key < KEYS; key++) {
    let sum = 0
    for (let a = 0; a < SLOTS; a++) sum += average[key * SLOTS + a]
    if (sum <= 0) continue
    for (let a = 0; a < SLOTS; a++) {
      const at = key * SLOTS + a
      bytes[at >> 1] |= Math.round((average[at] / sum) * LEVELS) << (at & 1 ? 4 : 0)
    }
  }
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x6000) text += String.fromCharCode(...bytes.subarray(i, i + 0x6000))
  return { version: 1, rows: btoa(text), trained }
}

const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river']

export class TableBlueprint {
  private rows: Uint8Array
  private targets = new Float64Array(SLOTS)
  /** How often it was consulted and how often it had an answer, for diagnostics. */
  asked = 0
  answered = 0

  constructor(file: TableFile) {
    const text = atob(file.rows)
    this.rows = Uint8Array.from(text, (c) => c.charCodeAt(0))
    if (this.rows.length !== Math.ceil((KEYS * SLOTS) / 2)) throw new Error('The table blueprint does not match this version of its situations')
  }

  strategyFor(obs: AIObservation): WeightedAction[] | null {
    const key = this.look(obs)
    if (key === null) return null
    this.asked++
    const me = obs.players.find((p) => p.id === obs.playerId)!
    const deepestOther = Math.max(...obs.players.filter((p) => p !== me && !p.folded).map((p) => p.stack + p.betThisStreet))
    const shove = Math.min(me.stack, deepestOther - me.betThisStreet)
    const absurd = absurdShove(shove, obs.potSize + obs.toCall, obs.bigBlind)
    const found: WeightedAction[] = []
    let sum = 0
    for (let slot = 0; slot < SLOTS; slot++) {
      if (this.targets[slot] === 0) continue
      const at = key * SLOTS + slot
      const weight = (this.rows[at >> 1] >> (at & 1 ? 4 : 0)) & LEVELS
      if (weight === 0) continue
      const played = slot === JAM && absurd && this.targets[BIG] > 0 ? BIG : slot
      const action = realise(obs, played, this.targets[played])
      const same = found.find((w) => w.action.type === action.type && w.action.amount === action.amount)
      if (same) same.probability += weight
      else found.push({ action, probability: weight })
      sum += weight
    }
    if (sum === 0) return null
    this.answered++
    for (const w of found) w.probability /= sum
    return found
  }

  /** The row for this spot, with the open bets left in `targets`; null where the table does not apply. */
  private look(obs: AIObservation): number | null {
    const street = STREETS.indexOf(obs.street)
    if (street < 0 || obs.ownCards.length !== 2 || !(obs.bigBlind > 0)) return null
    const seated = obs.players.filter((p) => p.position !== null)
    if (seated.length < 3) return null
    const order = preflopSeatOrder(seated.length)
    const seats = new Map(seated.map((p) => [p.id, Math.min(seated.length - 1 - order.indexOf(p.position!), SEAT.EARLY)]))
    const me = seated.find((p) => p.id === obs.playerId)
    const others = seated.filter((p) => p.id !== obs.playerId && !p.folded)
    if (!me || others.length === 0) return null

    let level = 0
    let raises = 0
    let callers = 0
    let raiser: string | null = null
    let lead: string | null = null
    let raisedBefore = false
    let preflopRaises = 0
    let streetsBet = 0
    const acted = new Set<string>()
    let now = -1
    const enter = (next: number) => {
      while (now < next) {
        if (raiser) lead = raiser
        if (now === PREFLOP) preflopRaises = raises
        else if (now > PREFLOP && raises > 0) streetsBet++
        now++
        level = now === PREFLOP ? obs.bigBlind : 0
        raises = 0
        callers = 0
        raiser = null
        acted.clear()
      }
    }
    enter(PREFLOP)
    for (const action of obs.actionHistory) {
      enter(STREETS.indexOf(action.street ?? obs.street))
      const to = action.amount ?? 0
      if ((action.type === 'bet' || action.type === 'raise' || action.type === 'all-in') && to > level) {
        level = to
        raises++
        callers = 0
        raiser = action.playerId
        if (action.playerId === me.id) raisedBefore = true
        acted.clear()
      } else if (action.type === 'call' || action.type === 'all-in') callers++
      acted.add(action.playerId)
    }
    enter(street)

    const mySeat = seats.get(me.id)!
    const raiserSeat = raiser === null ? -1 : (seats.get(raiser) ?? -1)
    const opponentMax = Math.max(...others.map((p) => p.stack + p.betThisStreet))
    const options: Options = {
      street,
      level: obs.currentBet,
      committed: me.betThisStreet,
      stack: me.stack,
      opponentMax,
      pot: obs.potSize,
      raises,
      callers,
      bigBlind: obs.bigBlind,
      smallBlind: mySeat === SEAT.SB,
      limping: false,
      outOfPosition: raiserSeat >= 0 && afterFlop(mySeat) < afterFlop(raiserSeat),
    }
    slotTargets(options, this.targets)
    const hole = toCardInts(obs.ownCards) as [CardInt, CardInt]
    if (street === PREFLOP) {
      return preflopKey(
        {
          seat: mySeat,
          raises,
          callers,
          raiser: raiserSeat,
          raisedBefore,
          level: obs.currentBet / obs.bigBlind,
          depth: Math.min(me.stack + me.betThisStreet, opponentMax) / obs.bigBlind,
        },
        classOf(hole[0], hole[1]),
      )
    }
    const toCall = Math.min(obs.toCall, me.stack)
    return postflopKey(
      {
        street,
        opponents: others.length,
        behind: others.some((p) => p.stack > 0 && !acted.has(p.id)),
        raises,
        toCall,
        pot: obs.potSize,
        behindStack: Math.min(me.stack, toCall + Math.max(...others.map((p) => p.stack))),
        lead: lead === null ? 'none' : lead === me.id ? 'me' : 'other',
        streetsBet,
        preflopRaises,
      },
      tableBucket(hole, toCardInts(obs.communityCards)),
    )
  }
}

/** Order of acting from the flop on: the small blind first, the button last. */
const afterFlop = (seat: number) => (seat === SEAT.SB ? 0 : seat === SEAT.BB ? 1 : 9 - seat)

function realise(obs: AIObservation, slot: number, target: number): PokerAction {
  const playerId = obs.playerId
  const legal = obs.legalActions
  if (slot === FOLD) return { playerId, type: legal.includes('check') ? 'check' : 'fold' }
  const type = legal.includes('raise') ? 'raise' : legal.includes('bet') ? 'bet' : null
  if (slot === CALL || (!type && slot !== JAM)) return { playerId, type: legal.includes('check') ? 'check' : legal.includes('call') ? 'call' : 'all-in' }
  if (!type) return { playerId, type: legal.includes('all-in') ? 'all-in' : legal.includes('check') ? 'check' : 'call' }
  const amount = slot === JAM ? obs.maxRaiseTo : Math.min(Math.max(Math.round(target), obs.minRaiseTo), obs.maxRaiseTo)
  return { playerId, type, amount }
}

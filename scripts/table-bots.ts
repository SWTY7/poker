import type { Agent } from '../src/ai/agent'
import type { AIObservation } from '../src/ai/observation'
import type { Fundamentals } from '../src/ai/psychology/psych-bot'
import type { PokerAction } from '../src/poker/game-state'
import type { Rng } from '../src/utils/random'
import { classOf } from '../src/math/combos'
import { OPEN_PERCENT, classStrengthOrder } from '../src/math/realization'
import { evaluate7, evaluateHand, categoryRankOfScore, PAIR, STRAIGHT, TWO_PAIR } from '../src/poker/fast/eval7'
import { rankOf, suitOf, toCardInts, type CardInt } from '../src/poker/fast/cards'

/**
 * Scripted opponents for the table benchmark. None of them adapts or
 * randomises, so a result against one is a statement about the bots.
 */

const toCall = (obs: AIObservation): PokerAction => ({
  type: obs.legalActions.includes('check') ? 'check' : obs.legalActions.includes('call') ? 'call' : 'all-in',
  playerId: obs.playerId,
})

const giveUp = (obs: AIObservation): PokerAction => ({
  type: obs.legalActions.includes('check') ? 'check' : 'fold',
  playerId: obs.playerId,
})

/** Bets or raises to `target` chips on this street, or as near as the rules allow. */
function raiseTo(obs: AIObservation, target: number): PokerAction {
  const type = obs.legalActions.includes('raise') ? 'raise' : obs.legalActions.includes('bet') ? 'bet' : null
  if (!type) return toCall(obs)
  const amount = Math.round(Math.min(Math.max(target, obs.minRaiseTo), obs.maxRaiseTo))
  if (amount >= obs.maxRaiseTo && obs.legalActions.includes('all-in')) return { type: 'all-in', playerId: obs.playerId }
  return { type, amount, playerId: obs.playerId }
}

const potRaise = (obs: AIObservation, fraction: number) =>
  raiseTo(obs, obs.currentBet + fraction * (obs.potSize + obs.toCall))

/** Checks or calls anything. */
export class AlwaysCall implements Agent {
  decideAction(obs: AIObservation): PokerAction {
    return toCall(obs)
  }
}

/** Raises three quarters of the pot at every turn until the stacks are in. */
export class AlwaysRaise implements Agent {
  decideAction(obs: AIObservation): PokerAction {
    return potRaise(obs, 0.75)
  }
}

let classRank: Float64Array | null = null
/** Where a starting hand sits, 0 best .. 1 worst, as a share of all 1,326 hands. */
export function startingRank(hole: CardInt[]): number {
  if (!classRank) {
    classRank = new Float64Array(169)
    let seen = 0
    for (const c of classStrengthOrder()) {
      const size = c < 0 ? 0 : comboCount(c)
      seen += size
      classRank[c] = seen / 1326
    }
  }
  return classRank[classOf(hole[0], hole[1])]
}
const counts = new Map<number, number>()
function comboCount(index: number): number {
  if (counts.size === 0) {
    for (let a = 0; a < 52; a++) {
      for (let b = a + 1; b < 52; b++) counts.set(classOf(a, b), (counts.get(classOf(a, b)) ?? 0) + 1)
    }
  }
  return counts.get(index) ?? 0
}

/** 0 nothing, 1 weak pair, 2 top pair or overpair, 3 two pair, 4 trips, 5 straight or better. */
export function madeHand(hole: CardInt[], board: CardInt[]): number {
  const all = [...hole, ...board]
  const score = all.length === 7 ? evaluate7(all[0], all[1], all[2], all[3], all[4], all[5], all[6]) : evaluateHand(all)
  const category = categoryRankOfScore(score)
  const onBoard = board.map(rankOf)
  const top = Math.max(...onBoard)
  const [a, b] = hole.map(rankOf)
  if (category < PAIR) return 0
  const boardPaired = new Set(onBoard).size < onBoard.length
  if (category === PAIR || (category === TWO_PAIR && boardPaired)) {
    if (a === b) return a > top ? 2 : 1
    if (!onBoard.includes(a) && !onBoard.includes(b)) return 0
    return (onBoard.includes(a) && a === top) || (onBoard.includes(b) && b === top) ? 2 : 1
  }
  if (category === TWO_PAIR) return 3
  if (category < STRAIGHT) return onBoard.filter((r) => r === a).length >= 3 ? 1 : 4
  return 5
}

/** A flush draw or an open-ended straight draw using a hole card, with cards to come. */
export function strongDraw(hole: CardInt[], board: CardInt[]): boolean {
  if (board.length >= 5) return false
  const all = [...hole, ...board]
  for (const suit of hole.map(suitOf)) if (all.filter((c) => suitOf(c) === suit).length === 4) return true
  const ranks = new Set(all.map(rankOf))
  for (let low = 0; low <= 8; low++) {
    const run = [low, low + 1, low + 2, low + 3]
    if (run.every((r) => ranks.has(r)) && low + 4 <= 12 && low > 0 && hole.some((c) => run.includes(rankOf(c)))) return true
  }
  return false
}

const raisesOnStreet = (obs: AIObservation) =>
  obs.actionHistory.filter((a) => (a.street ?? 'preflop') === obs.street && ['raise', 'bet', 'all-in'].includes(a.type))

/** A careful beginner: plays only good starting hands, bets good made hands, folds the rest. */
export class AbcPlayer implements Agent {
  decideAction(obs: AIObservation): PokerAction {
    const hole = toCardInts(obs.ownCards)
    if (obs.street === 'preflop') {
      const rank = startingRank(hole)
      const raises = raisesOnStreet(obs).length
      const limps = obs.actionHistory.filter((a) => a.type === 'call').length
      if (raises === 0) return rank <= 0.17 ? raiseTo(obs, (3 + limps) * obs.bigBlind) : giveUp(obs)
      if (rank <= (raises === 1 ? 0.03 : 0.012)) return raiseTo(obs, 3 * obs.currentBet)
      if (raises === 1 && rank <= 0.1) return toCall(obs)
      return raises === 2 && rank <= 0.03 ? toCall(obs) : giveUp(obs)
    }
    const board = toCardInts(obs.communityCards)
    const made = madeHand(hole, board)
    if (obs.toCall === 0) return made >= 2 ? potRaise(obs, 0.66) : giveUp(obs)
    if (made >= 3) return raisesOnStreet(obs).length >= 2 && made < 5 ? toCall(obs) : raiseTo(obs, 3 * obs.currentBet)
    const price = obs.toCall / (obs.potSize + obs.toCall)
    if (made === 2) return raisesOnStreet(obs).length >= 2 ? giveUp(obs) : toCall(obs)
    if (strongDraw(hole, board) && price <= 0.26) return toCall(obs)
    return giveUp(obs)
  }
}

/** Tighter by position and more aggressive: steals, three-bets, continuation bets, raises draws. */
export class TagPlayer implements Agent {
  decideAction(obs: AIObservation): PokerAction {
    const hole = toCardInts(obs.ownCards)
    const me = obs.players.find((p) => p.id === obs.playerId)!
    if (obs.street === 'preflop') {
      const rank = startingRank(hole)
      const raises = raisesOnStreet(obs)
      const limps = obs.actionHistory.filter((a) => a.type === 'call').length
      const width = me.position ? OPEN_PERCENT[me.position] * 0.85 : 0.2
      if (raises.length === 0) {
        if (me.position === 'BB' && obs.toCall === 0) return rank <= 0.12 ? raiseTo(obs, (4 + limps) * obs.bigBlind) : giveUp(obs)
        return rank <= (limps ? width * 0.7 : width) ? raiseTo(obs, (2.5 + limps) * obs.bigBlind) : giveUp(obs)
      }
      const opener = obs.players.find((p) => p.id === raises[0].playerId)
      const late = opener?.position === 'BTN' || opener?.position === 'CO' || opener?.position === 'SB'
      if (raises.length === 1) {
        if (rank <= (late ? 0.07 : 0.04)) return raiseTo(obs, 3.3 * obs.currentBet)
        return rank <= (me.position === 'BB' ? 0.22 : late ? 0.13 : 0.1) ? toCall(obs) : giveUp(obs)
      }
      if (rank <= 0.016) return raiseTo(obs, 2.4 * obs.currentBet)
      return raises.length === 2 && rank <= 0.05 ? toCall(obs) : giveUp(obs)
    }
    const board = toCardInts(obs.communityCards)
    const made = madeHand(hole, board)
    const draw = strongDraw(hole, board)
    const rivals = obs.players.filter((p) => !p.folded && p.id !== obs.playerId).length
    const preflopRaises = obs.actionHistory.filter((a) => (a.street ?? 'preflop') === 'preflop' && ['raise', 'all-in'].includes(a.type))
    const initiative = preflopRaises.at(-1)?.playerId === obs.playerId
    if (obs.toCall === 0) {
      if (made >= 2) return potRaise(obs, 0.7)
      if (draw && (initiative || rivals === 1)) return potRaise(obs, 0.6)
      return initiative && rivals === 1 && obs.street === 'flop' ? potRaise(obs, 0.45) : giveUp(obs)
    }
    const price = obs.toCall / (obs.potSize + obs.toCall)
    const raised = raisesOnStreet(obs).length >= 2
    if (made >= 4 || (made === 3 && !raised)) return raiseTo(obs, 3 * obs.currentBet)
    if (made === 3) return toCall(obs)
    if (made === 2) return raised || (obs.street === 'river' && price > 0.33) ? giveUp(obs) : toCall(obs)
    if (draw) return !raised && rivals === 1 && obs.street === 'flop' ? raiseTo(obs, 3 * obs.currentBet) : price <= 0.28 ? toCall(obs) : giveUp(obs)
    return made === 1 && rivals === 1 && obs.street === 'flop' && price <= 0.26 ? toCall(obs) : giveUp(obs)
  }
}

/** Plays a solved strategy as it is, with no character. Checks or folds where it has no answer. */
export class SolvedPlayer implements Agent {
  private source: Fundamentals
  private rng: Rng

  constructor(source: Fundamentals, rng: Rng) {
    this.source = source
    this.rng = rng
  }

  decideAction(obs: AIObservation): PokerAction {
    let roll = this.rng()
    const mix = this.source.strategyFor(obs)
    for (const { action, probability } of mix ?? []) {
      roll -= probability
      if (roll <= 0) return action
    }
    if (mix?.length) return mix[mix.length - 1].action
    return { playerId: obs.playerId, type: obs.legalActions.includes('check') ? 'check' : 'fold' }
  }
}

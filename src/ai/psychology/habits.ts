import type { ActionType } from '../../poker/game-state'
import { HUMAN_PROSPECT } from './prospect'

/**
 * The habits of people who play for fun, as feelings about the price.
 *
 * What separates a friendly table from a tough one is not random moves. It
 * is a few leaks almost everybody starts with: staying in feels cheaper than
 * it is, because it buys another card; raising feels dearer than it is,
 * because it might be raised back; and a bet bigger than the pot is
 * frightening whatever it means. Each is written here as chips a player
 * feels they gain or lose by an action, on top of what the action is worth,
 * so a clear decision stays clear and only the close ones go wrong.
 *
 * The fear of raising grows with the player's own loss aversion, so a
 * hothead at a friendly table still raises and a cautious player hardly ever.
 */

/** Share of the price of staying in that does not feel like spending. */
export interface Curiosity {
  preflop: number
  postflop: number
}
/** Most people's. */
const CURIOSITY: Curiosity = { preflop: 0.4, postflop: 0.25 }
/** People who came to see cards, not to fold: Lisbon, and an easy table. */
export const KEEN: Curiosity = { preflop: 0.75, postflop: 0.6 }
/** Preflop the feeling stops here: three big blinds is "a look", twenty is not. */
const LOOK_BIG_BLINDS = 3
/** Share of the chips put in beyond a call that feels lost already, to an average person. */
const TIMIDITY = { preflop: 0.08, postflop: 0.1 }
/** Share of a bet's excess over the pot that feels lost already. */
const FEAR = 0.4

export interface HabitSpot {
  preflop: boolean
  /** Chips to call, no more than the player has. */
  toCall: number
  /** The pot before calling, the bet being faced included. */
  pot: number
  bigBlind: number
  /** The player's loss aversion (prospect.ts's lambda); 1 feels no losses extra. */
  lossAversion: number
  /** How curious the player is; most people's `CURIOSITY` if left out. */
  curiosity?: Curiosity
}

/** Chips `type`, putting in `added`, feels better (or worse) than it is. */
export function habitBonus(habits: number, type: ActionType, added: number, spot: HabitSpot): number {
  if (habits <= 0 || type === 'fold' || type === 'check') return 0
  const { preflop, toCall, pot, bigBlind, lossAversion, curiosity: share = CURIOSITY } = spot
  const potBefore = pot - toCall
  const curiosity = preflop
    ? share.preflop * Math.min(toCall, LOOK_BIG_BLINDS * bigBlind)
    : share.postflop * Math.min(toCall, potBefore)
  const fear = preflop ? 0 : FEAR * Math.max(0, toCall - potBefore)
  const nerves = Math.max(0, (lossAversion - 1) / (HUMAN_PROSPECT.lambda - 1))
  const timidity = nerves * (preflop ? TIMIDITY.preflop : TIMIDITY.postflop) * Math.max(0, added - toCall)
  return habits * (curiosity - fear - timidity)
}

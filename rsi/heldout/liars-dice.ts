import { CHANCE, type Action, type Actor, type ChanceOutcome, type Game } from '../../src/gto/game'

/**
 * Held-out game for the RSI loop: a tiny Liar's Dice. Never shown to proposers.
 *
 * Each player secretly rolls one 3-sided die. Player 0 opens with a bid, then
 * players alternate. A bid (q, f) claims "at least q of the two dice show
 * face f". The ladder is ordered by quantity then face:
 *   (1,1) (1,2) (1,3) (2,1) (2,2) (2,3)  -> indices 0..5
 * A bid must be higher on the ladder than the previous one, or the player
 * calls ("c") the previous bid (not allowed as the opening move). The caller
 * wins 1 if the claim is false, loses 1 if true. After the top bid the only
 * move is to call.
 */

export interface LiarsDiceState {
  dice: number[]
  /** Ladder indices bid so far, in order. */
  bids: number[]
  called: boolean
}

export const LADDER: readonly { quantity: number; face: number }[] = [
  { quantity: 1, face: 1 },
  { quantity: 1, face: 2 },
  { quantity: 1, face: 3 },
  { quantity: 2, face: 1 },
  { quantity: 2, face: 2 },
  { quantity: 2, face: 3 },
]

const CALL: Action = 'c'

export const liarsDice: Game<LiarsDiceState> = {
  name: 'Liars dice (2 x d3)',
  bigBlind: 1,

  root(): LiarsDiceState {
    return { dice: [], bids: [], called: false }
  },

  isTerminal: (state) => state.called,

  actor(state): Actor {
    if (state.dice.length < 2) return CHANCE
    return (state.bids.length % 2) as 0 | 1
  },

  chanceOutcomes(): ChanceOutcome[] {
    return [1, 2, 3].map((face) => ({ action: String(face), probability: 1 / 3 }))
  },

  legalActions(state): Action[] {
    const last = state.bids.length === 0 ? -1 : state.bids[state.bids.length - 1]
    const actions: Action[] = []
    if (last >= 0) actions.push(CALL)
    for (let b = last + 1; b < LADDER.length; b++) actions.push(`b${b}`)
    return actions
  },

  apply(state, action): LiarsDiceState {
    if (state.dice.length < 2) return { ...state, dice: [...state.dice, Number(action)] }
    if (action === CALL) return { ...state, called: true }
    return { ...state, bids: [...state.bids, Number(action.slice(1))] }
  },

  /** Payoff to player 0. */
  utility(state): number {
    const bid = LADDER[state.bids[state.bids.length - 1]]
    const count = state.dice.filter((d) => d === bid.face).length
    const bidTrue = count >= bid.quantity
    // The caller is whoever acts after the last bid, i.e. the player who did not bid it.
    const bidder = (state.bids.length - 1) % 2
    const bidderWins = bidTrue
    const winner = bidderWins ? bidder : 1 - bidder
    return winner === 0 ? 1 : -1
  },

  infoSet(state): string {
    const player = state.bids.length % 2
    return `${state.dice[player]}:${state.bids.join(',') || '-'}`
  },
}

import { describe, expect, it } from 'vitest'
import type { AIObservation } from '../../../src/ai/observation'
import { PsychBot, type Fundamentals } from '../../../src/ai/psychology/psych-bot'
import { CAST, PRO } from '../../../src/ai/psychology/profile'
import type { Card } from '../../../src/poker/card'
import { createRng } from '../../../src/utils/random'

const SUITS = { c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' } as const
const card = (code: string) => ({ rank: code[0], suit: SUITS[code[1] as keyof typeof SUITS] }) as Card

/** Top pair, first to act into a pot of 100. */
function flop(hand: [string, string] = ['Ad', 'Kc']): AIObservation {
  return {
    playerId: 'hero',
    ownCards: hand.map(card),
    communityCards: ['Ah', '8d', '3s'].map(card),
    potSize: 100,
    players: [
      { id: 'hero', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false },
      { id: 'villain', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false },
    ],
    legalActions: ['check', 'bet'],
    street: 'flop',
    currentBet: 0,
    toCall: 0,
    minRaiseTo: 20,
    maxRaiseTo: 1000,
    actionHistory: [],
    bigBlind: 20,
  }
}

const betting = (amount: number): Fundamentals => ({
  strategyFor: (obs) => [{ action: { playerId: obs.playerId, type: 'bet', amount }, probability: 1 }],
})

describe('bet sizes', () => {
  it('are at least half the pot when a bot goes by its own judgement', () => {
    const sizes: number[] = []
    CAST.forEach((profile, i) => {
      const bot = new PsychBot({ ...profile, discipline: 0 }, 1000, createRng(i))
      for (const hand of [['Ad', 'Kc'], ['8h', '8c'], ['6d', '5d']] as [string, string][]) {
        const action = bot.decideAction(flop(hand))
        if (action.type === 'bet') sizes.push(action.amount!)
      }
    })
    expect(sizes.length).toBeGreaterThan(0)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(50)
  })

  it('turn a solved third of the pot into half, and leave the bigger solved sizes alone', () => {
    const studied = { ...PRO, discipline: 1 }
    const play = (amount: number) => {
      const bot = new PsychBot(studied, 1000, createRng(5))
      bot.useFundamentals(betting(amount))
      return bot.decideAction(flop())
    }
    expect(play(33)).toMatchObject({ type: 'bet', amount: 50 })
    expect(play(75)).toMatchObject({ type: 'bet', amount: 75 })
  })
})

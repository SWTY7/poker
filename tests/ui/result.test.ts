import { describe, expect, it } from 'vitest'
import type { Card } from '../../src/poker/card'
import type { PlayerState } from '../../src/poker/player'
import { bestFive, handOutcome, placeOnLeaving, splitHandName, type EndState } from '../../src/ui/result'

const card = (s: string): Card => ({ rank: s[0], suit: { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[s[1]] }) as Card
const cards = (s: string) => s.split(' ').map(card)

const player = (id: string, hole: string, paid: number, folded = false) =>
  ({ id, name: id.toUpperCase(), holeCards: cards(hole), folded, totalContributed: paid }) as PlayerState

const end = (players: PlayerState[], results: EndState['lastResults'], board = '2c 7d 9h Js Kd'): EndState => ({
  handInProgress: false,
  players,
  communityCards: cards(board),
  dealerIndex: 0,
  lastResults: results,
})

describe('the end of a hand', () => {
  it('says who won and shows the best hand first', () => {
    const out = handOutcome(
      end([player('me', 'As Ad', 100), player('b', 'Ks Kc', 100), player('c', '3s 4s', 20, true)], [{ potAmount: 220, winnerIds: ['b'], category: 'x' }]),
      'me',
    )!
    expect(out.headline).toBe('B wins 220')
    expect(out.rows.map((r) => r.id)).toEqual(['b', 'me'])
    expect(out.rows[0].title).toMatch(/three/i)
    expect(out.pots).toEqual([])
    expect(out.winning?.hand).toBe('Three kings')
    expect(out.winning?.cards).toEqual(out.rows[0].best)
  })

  it('shows no cards when everyone else folded', () => {
    const out = handOutcome(end([player('me', 'As Ad', 30), player('b', 'Ks Kc', 10, true)], [{ potAmount: 40, winnerIds: ['me'] }]), 'me')!
    expect(out).toMatchObject({ headline: 'You win 40', folded: true, rows: [] })
  })

  it('splits a pot', () => {
    const out = handOutcome(
      end([player('me', 'As 3d', 50), player('b', 'Ad 4c', 50)], [{ potAmount: 100, winnerIds: ['me', 'b'], category: 'x' }]),
      'me',
    )!
    expect(out.headline).toBe('You split 100')
    expect(out.rows.map((r) => r.won)).toEqual([50, 50])
  })

  it('adds up pots that went to the same winners', () => {
    const three = [player('me', 'As 3d', 100), player('b', 'Ad 4c', 100), player('c', '3s 4s', 50)]
    const pots = (ids: string[]) => [
      { potAmount: 150, winnerIds: ids, category: 'x' },
      { potAmount: 100, winnerIds: ids, category: 'x' },
    ]
    expect(handOutcome(end(three, pots(['me', 'b'])), 'me')).toMatchObject({ headline: 'You split 250', pots: [] })
    expect(handOutcome(end(three, pots(['b'])), 'me')).toMatchObject({ headline: 'B wins 250', pots: [] })
  })

  it('names the main and the side pot, and hands back what nobody matched', () => {
    const out = handOutcome(
      end(
        [player('me', 'Ks Kc', 50), player('b', 'As Ad', 200), player('c', '3s 4s', 300)],
        [
          { potAmount: 150, winnerIds: ['me'], category: 'x' },
          { potAmount: 300, winnerIds: ['b'], category: 'x' },
          { potAmount: 100, winnerIds: ['c'] },
        ],
      ),
      'me',
    )!
    expect(out.headline).toBe('You win 150')
    expect(out.pots).toEqual(['Main pot 150 to you', 'Side pot 300 to B', '100 back to C'])
    expect(out.rows.find((r) => r.id === 'c')).toMatchObject({ won: 0, returned: 100 })
  })

  it('has nothing to say while a hand is on', () => {
    expect(handOutcome({ ...end([], []), handInProgress: true }, null)).toBeNull()
  })

  it('puts a wheel in order with the ace last', () => {
    expect(bestFive(cards('As 2d 3c 4h 5s Kd Kc'))!.cards.map((c) => c.rank).join('')).toBe('5432A')
    expect(splitHandName('King-high flush')).toEqual({ title: 'Flush', detail: 'king high' })
  })
})

describe('leaving a tournament early', () => {
  const state = (out: string[]) => ({
    eliminationOrder: out,
    players: ['me', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, isEliminated: out.includes(id) }) as PlayerState),
  })

  it('keeps the place you went out in while you watch the others', () => {
    expect(placeOnLeaving(state(['me']), 'me', 6)).toEqual({ position: 6, busted: true })
    expect(placeOnLeaving(state(['b', 'me', 'c', 'd']), 'me', 6)).toEqual({ position: 5, busted: true })
  })

  it('puts you last of those still in when you quit', () => {
    expect(placeOnLeaving(state([]), 'me', 6)).toEqual({ position: 6, busted: false })
    expect(placeOnLeaving(state(['b', 'c']), 'me', 6)).toEqual({ position: 4, busted: false })
  })
})

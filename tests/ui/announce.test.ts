import { describe, expect, it } from 'vitest'
import { announce } from '../../src/ui/say'
import { parseCardCode } from '../../src/review/hand-review'
import type { HandLogEntry } from '../../src/poker/game-state'

const entry = (e: Partial<HandLogEntry>): HandLogEntry => ({ seq: 1, street: 'preflop', kind: 'action', potAfter: 0, ...e }) as HandLogEntry

describe('what a screen reader hears', () => {
  it('says whose turn it is and what it costs', () => {
    expect(announce([], true, 40)).toBe('Your turn. 40 to call.')
    expect(announce([], true, 0)).toBe('Your turn. You can check.')
  })
  it('names who acted, posted a blind, and the cards dealt', () => {
    expect(announce([entry({ actionType: 'raise', playerName: 'Bo', toAmount: 80 })], false, 0)).toBe('Bo raises to 80')
    expect(announce([entry({ kind: 'blind', message: 'big blind', playerName: 'Bo', amount: 20 })], false, 0)).toBe('Bo posts the big blind, 20')
    const cards = ['As', 'Kd', '2c'].map((c) => parseCardCode(c)!)
    expect(announce([entry({ kind: 'deal', street: 'flop', cards })], false, 0)).toMatch(/^flop: .+, .+, .+/)
  })
  it('says the street when real cards are dealt by hand', () => {
    expect(announce([entry({ kind: 'deal', street: 'turn' })], false, 0)).toBe('turn')
  })
})

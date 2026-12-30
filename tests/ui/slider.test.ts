import { describe, expect, it } from 'vitest'
import { HoldemEngine } from '../../src/poker/game-engine'
import { applyAction, getLegalActions, maxRaiseTargetAmount, minRaiseTargetAmount } from '../../src/poker/betting'
import { totalPot } from '../../src/poker/pot'
import { createRng } from '../../src/utils/random'
import { niceStep, potShare, railMarks, railModel, railStops, raiseStops, raiseTo, type RailInput } from '../../src/ui/slider'

const spot = (over: Partial<RailInput> = {}): RailInput => ({
  legalActions: ['fold', 'call', 'raise', 'all-in'],
  toCall: 40,
  minRaiseTo: 80,
  maxRaiseTo: 2000,
  stack: 2000,
  pot: 60,
  step: 10,
  ...over,
})

describe('the slider', () => {
  it('starts on call when there is a bet, and on check when there is not', () => {
    expect(railModel(spot()).base).toMatchObject({ type: 'call', label: 'Call 40' })
    expect(railModel(spot({ legalActions: ['check', 'bet', 'all-in'], toCall: 0 })).base).toMatchObject({ type: 'check', label: 'Check' })
  })

  it('has no fold when checking is free', () => {
    expect(railModel(spot({ legalActions: ['check', 'bet', 'all-in'], toCall: 0 })).fold).toBeNull()
    expect(railStops(railModel(spot()))[0].type).toBe('fold')
  })

  it('runs from the minimum raise to all-in, always upwards', () => {
    const { raises } = railModel(spot())
    expect(raises[0]).toMatchObject({ type: 'raise', amount: 80, allIn: false })
    expect(raises[raises.length - 1]).toMatchObject({ type: 'all-in', label: 'All in 2,000', allIn: true })
    const amounts = raises.slice(0, -1).map((r) => r.amount!)
    expect([...amounts].sort((a, b) => a - b)).toEqual(amounts)
    expect(new Set(amounts).size).toBe(amounts.length)
  })

  it('calls a first bet a bet and a later one a raise', () => {
    expect(railModel(spot({ legalActions: ['check', 'bet', 'all-in'], toCall: 0, minRaiseTo: 20 })).raises[0]).toMatchObject({ type: 'bet', label: 'Bet 20' })
    expect(railModel(spot()).raises[0].label).toBe('Raise to 80')
  })

  it('calls for less with a short stack, marked as all-in, with nothing beyond it', () => {
    const m = railModel(spot({ legalActions: ['fold', 'call'], toCall: 500, stack: 120, maxRaiseTo: 120 }))
    expect(m.base).toMatchObject({ type: 'call', label: 'Call 120', allIn: true })
    expect(m.raises).toEqual([])
  })

  it('offers only all-in when the stack is short of a full raise', () => {
    const m = railModel(spot({ legalActions: ['fold', 'call', 'all-in'], toCall: 100, stack: 150, minRaiseTo: 200, maxRaiseTo: 150 }))
    expect(m.raises).toHaveLength(1)
    expect(m.raises[0]).toMatchObject({ type: 'all-in', label: 'All in 150' })
    expect(railMarks(m, true)).toEqual([{ at: 1, label: 'All in' }])
  })

  it('offers no raise when nobody can answer one', () => {
    expect(railModel(spot({ canBeCalled: false })).raises).toEqual([])
  })

  it('holds typed and pot-sized amounts inside the limits', () => {
    expect(raiseTo(spot(), 1)).toMatchObject({ amount: 80 })
    expect(raiseTo(spot(), 333)).toMatchObject({ type: 'raise', amount: 333 })
    expect(raiseTo(spot(), 99_999)).toMatchObject({ type: 'all-in' })
    expect(potShare(spot({ pot: 100, toCall: 40 }), 1)).toBe(180)
    expect(potShare(spot({ pot: 0, toCall: 0 }), 0.5)).toBe(80)
    expect(potShare(spot({ pot: 90_000 }), 1)).toBe(2000)
  })

  it('counts chips already bet this street in a pot-sized raise', () => {
    // 20 of a 2,000 stack is in: call 40 more to 60, then the pot of 140 on top.
    expect(potShare(spot({ stack: 1980, pot: 100, toCall: 40 }), 1)).toBe(200)
  })

  it('keeps steps readable for any stack', () => {
    for (const max of [3, 21, 150, 999, 12_345, 1_000_000]) {
      const stops = raiseStops(2, max, 1)
      expect(stops[0]).toBe(2)
      expect(stops[stops.length - 1]).toBe(max)
      expect(stops.length).toBeLessThanOrEqual(25)
    }
    expect(raiseStops(50, 50, 5)).toEqual([50])
    expect(niceStep(10, 5)).toBe(5)
    expect(niceStep(5000, 5)).toBeGreaterThan(50)
  })
})

/** Plays random hands and checks that the rules accept every stop the slider offers. */
describe('every stop is a legal move', () => {
  for (const count of [2, 6, 10]) {
    it(`with ${count} players, deep and short stacks`, () => {
      const rng = createRng(count)
      const seen = new Set<string>()
      for (let table = 0; table < 40; table++) {
        const players = Array.from({ length: count }, (_, i) => ({
          id: `p${i}`,
          name: `P${i}`,
          stack: Math.ceil(rng() * (i % 2 ? 60 : 1500)) + 1,
        }))
        const engine = new HoldemEngine(players, { smallBlind: 5, bigBlind: 10, ante: 0 }, rng)
        engine.startHand()
        for (let guard = 0; engine.state.handInProgress && guard < 200; guard++) {
          const state = engine.state
          const me = state.players[state.currentPlayerIndex]
          const stops = railStops(
            railModel({
              legalActions: getLegalActions(state, me.id),
              toCall: Math.max(0, state.currentBet - me.betThisStreet),
              minRaiseTo: minRaiseTargetAmount(state),
              maxRaiseTo: maxRaiseTargetAmount(state, me.id),
              stack: me.stack,
              pot: totalPot(state.players),
              step: 5,
              canBeCalled: state.players.some((p) => p.id !== me.id && !p.folded && !p.isAllIn && !p.isEliminated),
            }),
          )
          for (const stop of stops) {
            seen.add(stop.type)
            const copy = structuredClone({ ...state, deck: null }) as unknown as typeof state
            expect(() => applyAction(copy, { playerId: me.id, type: stop.type, amount: stop.amount }), stop.label).not.toThrow()
          }
          const pick = stops[Math.floor(rng() * stops.length)]
          engine.act({ playerId: me.id, type: pick.type, amount: pick.amount })
        }
        expect(engine.state.handInProgress).toBe(false)
      }
      expect([...seen].sort()).toEqual(['all-in', 'bet', 'call', 'check', 'fold', 'raise'])
    })
  }
})

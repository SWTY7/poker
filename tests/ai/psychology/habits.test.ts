import { describe, expect, it } from 'vitest'
import { habitBonus, type HabitSpot } from '../../../src/ai/psychology/habits'

const spot = (over: Partial<HabitSpot> = {}): HabitSpot => ({
  preflop: false,
  toCall: 100,
  pot: 300,
  bigBlind: 20,
  lossAversion: 2.25,
  ...over,
})

describe('casual habits', () => {
  it('leave a player without them exactly as they were', () => {
    for (const type of ['fold', 'check', 'call', 'bet', 'raise', 'all-in'] as const) {
      expect(habitBonus(0, type, 100, spot())).toBe(0)
    }
  })

  it('never touch folding or a free check', () => {
    expect(habitBonus(1, 'fold', 0, spot())).toBe(0)
    expect(habitBonus(1, 'check', 0, spot())).toBe(0)
  })

  it('make a fair price feel cheap, in proportion to how casual the player is', () => {
    const full = habitBonus(1, 'call', 100, spot())
    expect(full).toBeGreaterThan(0)
    expect(full).toBeLessThan(100)
    expect(habitBonus(0.5, 'call', 100, spot())).toBeCloseTo(full / 2)
  })

  it('stop at a look before the flop: twenty big blinds is no cheaper a mistake than three', () => {
    const look = habitBonus(1, 'call', 60, spot({ preflop: true, toCall: 60, pot: 90 }))
    const shove = habitBonus(1, 'call', 400, spot({ preflop: true, toCall: 400, pot: 430 }))
    expect(shove).toBe(look)
  })

  it('shrink from a bet well over the pot', () => {
    expect(habitBonus(1, 'call', 900, spot({ toCall: 900, pot: 1200 }))).toBeLessThan(0)
  })

  it('make raising feel dearer than calling, and more so to a loss-averse player', () => {
    const raise = (lossAversion: number) => habitBonus(1, 'raise', 300, spot({ lossAversion }))
    expect(raise(2.25)).toBeLessThan(habitBonus(1, 'call', 100, spot()))
    expect(raise(3.2)).toBeLessThan(raise(1.8))
  })
})

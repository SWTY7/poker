import { describe, expect, it } from 'vitest'
import CAST from '../../src/ui/cast.json'
import { piles } from '../../src/ui/first/Chips'
import { castFor, personUrl, roomUrl } from '../../src/ui/first/people'
import { seatPlan } from '../../src/ui/first/plan'
import { dialAngle, turnBy } from '../../src/ui/first/turn'
import { CITIES } from '../../src/game/tour'

const SCREENS = [
  [360, 740],
  [390, 844],
  [430, 932],
  [820, 1180],
  [844, 390],
  [932, 430],
  [1194, 834],
  [1440, 900],
]

describe('seatPlan', () => {
  for (const [w, h] of SCREENS) {
    it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])(`${w}x${h} fits %i opponents`, (n) => {
      const plan = seatPlan(n, w, h)
      expect(plan.seats).toHaveLength(n)
      const { board, hero } = plan
      const half = board.card * 2.5 + board.gap * 2
      expect(half * 2).toBeLessThanOrEqual(w)
      expect(board.y + board.card * 1.4).toBeLessThan(hero.y + 1)
      expect(hero.y + hero.card * 1.4).toBeLessThanOrEqual(h)
      for (const s of plan.seats) {
        // Nobody sits off the screen, under the header, or on the board.
        expect(s.x).toBeGreaterThan(0)
        expect(s.x).toBeLessThan(w)
        expect(s.y - s.size * 0.93).toBeGreaterThan(40)
        expect(s.size).toBeGreaterThan(50)
        // Chips and shown cards stay off the board.
        const onBoard = (p: { x: number; y: number }, r: number, up: number) =>
          Math.abs(p.x - board.x) < half + r && p.y + up > board.y && p.y - up < board.y + board.card * 1.4
        expect(onBoard(s.bet, 0, 0)).toBe(false)
        expect(onBoard(s.shown, s.shown.card, s.shown.card * 0.7)).toBe(false)
        expect(s.shown.x - s.shown.card).toBeGreaterThan(0)
        expect(s.shown.x + s.shown.card).toBeLessThan(w)
      }
      // Two people showing next to each other: every card stays readable.
      plan.seats.slice(1).forEach((s, i) => {
        const [a, b] = [plan.seats[i].shown, s.shown]
        const clear = Math.max(Math.abs(a.x - b.x) / (a.card * 2), Math.abs(a.y - b.y) / (a.card * 1.4))
        expect(clear).toBeGreaterThan(0.7)
      })
    })
  }
})

describe('the cast', () => {
  it('has both pictures of everyone and a room for every city', () => {
    for (const id of Object.keys(CAST)) {
      expect(personUrl(id), id).toBeTruthy()
      expect(personUrl(id, true), id).toBeTruthy()
    }
    for (const c of CITIES) expect(roomUrl(c.id), c.id).toBeTruthy()
  })

  it('never seats the same person twice, and people keep theirs', () => {
    const seats = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, name: `Player ${i + 1}`, human: true }))
    const cast = castFor(seats)
    expect(new Set(cast.values()).size).toBe(9)
    expect(castFor(seats)).toEqual(cast)
  })
})

describe('the dial', () => {
  it('turns through the bottom without a jump and stops at both ends', () => {
    expect(turnBy(0.5, 170, -170)).toBeCloseTo(0.5 + 20 / 270)
    expect(turnBy(0.02, 0, -90)).toBe(0)
    expect(turnBy(0.98, 0, 90)).toBe(1)
    expect([dialAngle(0), dialAngle(1)]).toEqual([-135, 135])
  })
})

describe('chips', () => {
  it('draws at most three piles of five', () => {
    for (const amount of [1, 20, 80, 1234, 9999, 250_000, 12_000_000]) {
      const all = piles(amount)
      expect(all.length).toBeGreaterThan(0)
      expect(all.length).toBeLessThanOrEqual(3)
      for (const p of all) expect(p.count).toBeLessThanOrEqual(5)
    }
    expect(piles(0)).toEqual([])
  })
})

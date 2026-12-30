import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CityRow, TourHub } from '../../src/ui/TourHub'
import { TournamentResults } from '../../src/ui/TournamentResults'
import { nextCity } from '../../src/ui/tour-next'
import { hasCityArt } from '../../src/ui/city-art'
import { CITIES, newTour, prizesFor, recordTourResult, tourStatus, type TourData } from '../../src/game/tour'

const noop = () => undefined
const money = (n: number) => `$${n.toLocaleString('en-US')}`
const clean = (html: string) => html.replace(/<!-- -->/g, '')

/** One city, opened up. */
function opened(id: string, bankroll: number, tour: TourData = newTour()): string {
  const status = tourStatus(tour, bankroll).find((s) => s.city.id === id)!
  return clean(renderToString(<CityRow status={status} tour={tour} open onOpen={noop} onPlay={noop} />))
}
const hub = (bankroll: number, tour: TourData = newTour()) =>
  clean(renderToString(<TourHub tour={tour} bankroll={bankroll} onPlay={noop} onBack={noop} />))

describe('World Tour', () => {
  it('lists every city and opens one', () => {
    const html = hub(1_234)
    for (const city of CITIES) expect(html).toContain(city.city)
    expect(html.match(/tour-open/g)).toHaveLength(1)
    expect(html).toContain('$1,234')
  })

  it('has a picture for every city', () => {
    for (const city of CITIES) expect(hasCityArt(city.id), city.id).toBe(true)
  })

  it('says what the open city costs and pays; the seating screen has the rest', () => {
    for (const city of CITIES) {
      const r = opened(city.id, 1_000)
      expect(r).toContain(city.city)
      expect(r).toContain(money(city.buyIn))
      expect(r).toContain(money(prizesFor(city)[0]))
    }
  })

  it('shows the total won on tour', () => {
    const tour = recordTourResult(newTour(), 'lisbon', 1)
    expect(hub(1_234, tour)).toContain(`won ${money(tour.winnings)} on tour`)
  })

  it('opens only the first city on a new tour and says what unlocks the rest', () => {
    expect(opened('lisbon', 50_000)).toContain('tour-play')
    const prague = opened('prague', 50_000)
    expect(prague).not.toContain('tour-play')
    expect(prague).toContain('Finish in the top 3 in Lisbon to unlock')
  })

  it('opens the next city after a top-3 finish, but not after 4th', () => {
    expect(opened('prague', 50_000, recordTourResult(newTour(), 'lisbon', 3))).toContain('tour-play')
    expect(opened('prague', 50_000, recordTourResult(newTour(), 'lisbon', 4))).not.toContain('tour-play')
  })

  it('says how short the bankroll is when a city is open but too dear', () => {
    const prague = opened('prague', 100, recordTourResult(newTour(), 'lisbon', 2))
    expect(prague).not.toContain('tour-play')
    expect(prague).toContain('Needs a $250 bankroll ($150 short)')
  })

  it('shows your best finish and wins', () => {
    let tour = recordTourResult(newTour(), 'lisbon', 1)
    tour = recordTourResult(tour, 'lisbon', 3)
    expect(opened('lisbon', 1_000, tour)).toMatch(/Best 1st.*1 win/)
    expect(opened('lisbon', 1_000)).not.toContain('Best')
  })

  it('wires Play to the city id, and only where you can play', () => {
    const onPlay = vi.fn()
    const statuses = tourStatus(newTour(), 50_000)
    const find = (node: unknown, out: { onClick?: () => void }[] = []) => {
      if (!node || typeof node !== 'object') return out
      const n = node as { type?: unknown; props?: { children?: unknown; onClick?: () => void } }
      if (n.type === 'button') out.push(n.props ?? {})
      for (const child of [n.props?.children].flat()) find(child, out)
      return out
    }
    const show = (i: number) => find(CityRow({ status: statuses[i], tour: newTour(), open: true, onOpen: noop, onPlay }))
    expect(show(0)).toHaveLength(1)
    show(0)[0].onClick?.()
    expect(onPlay).toHaveBeenCalledWith('lisbon')
    expect(show(1)).toHaveLength(0)
  })

  it('opens the furthest city you can enter and have not placed in', () => {
    const at = (tour: TourData, bankroll: number) => nextCity(tourStatus(tour, bankroll), tour).city.id
    expect(at(newTour(), 1_000)).toBe('lisbon')
    const placed = recordTourResult(newTour(), 'lisbon', 2)
    expect(at(placed, 1_000)).toBe('prague')
    expect(at(placed, 120)).toBe('lisbon')
    expect(at(placed, 0)).toBe('prague')
  })
})

describe('TournamentResults (tour)', () => {
  it('prints the top-3 payout line and the city', () => {
    const city = CITIES[0]
    const purse = prizesFor(city).reduce((a, b) => a + b, 0)
    const html = clean(renderToString(
      <TournamentResults
        outcome={{
          standings: [{ playerId: 'p0', position: 2 }],
          names: { p0: 'You' },
          humanId: 'p0',
          fieldSize: 6,
          prizePool: purse,
          buyIn: city.buyIn,
          city: city.city,
          forfeited: true,
        }}
        onDone={noop}
      />,
    ))
    const [a, b, c] = prizesFor(city)
    expect(html).toContain('Top 3 paid')
    expect(html).toContain(`1st ${money(a)}`)
    expect(html).toContain(`2nd ${money(b)}`)
    expect(html).toContain(`3rd ${money(c)}`)
    expect(html).toContain('Back to the World Tour')
  })
})

import { recordOf, type CityStatus, type TourData } from '../game/tour'

/**
 * The city to open first: the furthest one you can enter that you haven't yet
 * finished top 3 in, or else the furthest one you can enter at all. With no
 * money for any, the first one that is unlocked furthest along.
 */
export function nextCity(statuses: CityStatus[], tour: TourData): CityStatus {
  const back = [...statuses].reverse()
  return (
    back.find((s) => s.playable && recordOf(tour, s.city.id).top3 === 0) ??
    back.find((s) => s.playable) ??
    back.find((s) => s.unlocked) ??
    statuses[0]
  )
}

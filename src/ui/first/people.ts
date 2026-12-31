import CAST from '../cast.json'
import { castIdOf } from '../Portrait'

const files = import.meta.glob<string>('../../assets/first-seat/people/*.webp', {
  eager: true,
  query: '?no-inline',
  import: 'default',
})
const rooms = import.meta.glob<string>('../../assets/first-seat/rooms/*.webp', {
  eager: true,
  query: '?no-inline',
  import: 'default',
})
const named = (all: Record<string, string>) =>
  new Map(Object.entries(all).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]))
const PEOPLE = named(files)
const ROOMS = named(rooms)
const IDS = Object.keys(CAST)

/** The picture of someone from the cast, facing you or turned towards the table. */
export const personUrl = (id: string, side = false): string | undefined => PEOPLE.get(side ? `${id}-side` : id)

/** The room behind the table; the cash game and quick play have one of their own. */
export const roomUrl = (cityId: string | undefined): string | undefined => ROOMS.get(cityId ?? 'lisbon')

/**
 * Who sits in for each player. Bots look like themselves; people around one
 * device borrow someone, always the same one, and nobody appears twice.
 */
export function castFor(seats: readonly { id: string; name: string; human?: boolean }[]): Map<string, string> {
  const out = new Map<string, string>()
  const taken = new Set<string>()
  const seat = (id: string, cast: string) => {
    out.set(id, cast)
    taken.add(cast)
  }
  for (const s of seats) {
    const own = s.human ? undefined : castIdOf(s.name)
    if (own && !taken.has(own)) seat(s.id, own)
  }
  for (const s of seats) {
    if (out.has(s.id)) continue
    let at = [...s.name].reduce((sum, c) => (sum * 31 + (c.codePointAt(0) ?? 0)) % 9973, 7) % IDS.length
    while (taken.has(IDS[at]) && taken.size < IDS.length) at = (at + 1) % IDS.length
    seat(s.id, IDS[at])
  }
  return out
}

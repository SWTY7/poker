import { cityById } from '../../src/game/tour'
import { ROSTER } from '../../src/game/rivals'
import { createRng, shuffle, type Rng } from '../../src/utils/random'
import { CAST, randomizeProfile, type PsychProfile } from './psychology/profile'

/** The strength each city added before the change: [discipline, level]. */
const STRENGTH: Record<string, [number, number]> = {
  lisbon: [0, 0],
  prague: [0.05, 0],
  'cape-town': [0.1, 0],
  'buenos-aires': [0.15, 0],
  macau: [0.2, 1],
  'monte-carlo': [0.25, 1],
  singapore: [0.3, 1],
  'las-vegas': [0.35, 2],
  sydney: [0.4, 2],
}

/** The five opponents at a city's table, as planEvent seated them. */
export function baselineEvent(cityId: string, rng: Rng): PsychProfile[] {
  const city = cityById(cityId)
  if (!city) throw new Error(`No city ${cityId}`)
  const [discipline, level] = STRENGTH[cityId]
  const boosted = (p: PsychProfile): PsychProfile => ({
    ...p,
    discipline: Math.min(p.discipline + discipline, 1),
    level: p.level + level,
  })
  const seats = city.rivals.map((id) => {
    const rival = ROSTER.find((r) => r.id === id)!
    const archetype = CAST.find((p) => p.name === rival.archetype)!
    return boosted(randomizeProfile(archetype, createRng(rival.seed)))
  })
  const archetype = CAST[Math.floor(rng() * CAST.length)]
  rng() // the walk-in's name
  seats.push(boosted(randomizeProfile(archetype, rng)))
  shuffle(seats, rng)
  return seats
}

/** Opponent panels and deterministic seed ranges. Frozen: change it and the experiment restarts. */

export type PanelName = 'search' | 'heldout' | 'vault'

export interface OpponentDescriptor {
  id: string
  kind: string
  params: Record<string, number | string | boolean>
}

export interface Panel {
  name: PanelName
  opponents: OpponentDescriptor[]
}

/** propose = seeds the candidate generator may see; retest = fresh seeds for confirmation. */
export type SeedPurpose = 'propose' | 'retest'

const PANELS: readonly PanelName[] = ['search', 'heldout', 'vault']
const PURPOSES: readonly SeedPurpose[] = ['propose', 'retest']
export const SEEDS_PER_RANGE = 1_000_000

/** Half-open seed range [start, end). Distinct (panel, round, purpose) triples never overlap. */
export function seedRange(panel: PanelName, round: number, purpose: SeedPurpose): { start: number; end: number } {
  if (!Number.isInteger(round) || round < 0) throw new RangeError(`bad round ${round}`)
  const slot = (round * PANELS.length + PANELS.indexOf(panel)) * PURPOSES.length + PURPOSES.indexOf(purpose)
  const start = slot * SEEDS_PER_RANGE
  return { start, end: start + SEEDS_PER_RANGE }
}

/** First `count` seeds of a range. */
export function seedsFor(panel: PanelName, round: number, purpose: SeedPurpose, count: number): number[] {
  const { start, end } = seedRange(panel, round, purpose)
  if (count > end - start) throw new RangeError('count exceeds seed range')
  return Array.from({ length: count }, (_, i) => start + i)
}

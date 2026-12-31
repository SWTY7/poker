import type { RailMove } from '../slider'

/** The dial turns this many degrees, from the smallest raise to all in, open at the bottom. */
export const SWEEP = 270

/** Where the mark points for a share of the way, in degrees clockwise from the top. */
export const dialAngle = (share: number) => -SWEEP / 2 + SWEEP * share

/** The share after the finger goes from one angle to another. It stops at both ends. */
export function turnBy(share: number, from: number, to: number): number {
  // The short way round, so passing the bottom of the circle is not a jump.
  const by = ((((to - from + 180) % 360) + 360) % 360) - 180
  return Math.min(1, Math.max(0, share + by / SWEEP))
}

/** How far around the dial a raise sits, between the stops on either side of it. */
export function shareOf(move: RailMove, raises: RailMove[], max: number): number {
  if (raises.length < 2) return 0
  if (move.allIn) return 1
  const value = move.amount ?? max
  const i = raises.findIndex((r) => (r.amount ?? max) >= value)
  if (i <= 0) return i === 0 ? 0 : 1
  const lo = raises[i - 1].amount ?? max
  const hi = raises[i].amount ?? max
  return (i - 1 + (hi > lo ? (value - lo) / (hi - lo) : 1)) / (raises.length - 1)
}

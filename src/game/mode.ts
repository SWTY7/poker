import type { Profile } from './profile'
import { recordCashSession } from './profile'

export interface TableExit {
  finalStack: number
  handsPlayed: number
  biggestPot: number
}

/**
 * What leaving a non-tournament table does to the profile. A cash game settles
 * against the buy-in that was taken on the way in; a Quick Play table never
 * took one, so it hands the profile back untouched.
 */
export function profileAfterTableExit(
  profile: Profile,
  entry: { mode: 'cash' | 'quick'; buyIn: number },
  exit: TableExit,
): Profile {
  if (entry.mode === 'quick') return profile
  return recordCashSession(profile, { buyIn: entry.buyIn, ...exit })
}

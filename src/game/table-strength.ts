import { KEEN } from '../ai/psychology/habits'
import type { PsychProfile } from '../ai/psychology/profile'
import { readEnum, writeString } from '../utils/storage'

/**
 * Easy or hard, for Quick Play and cash tables (the World Tour sets its own
 * strength, city by city). An easy table has the same characters, with the
 * beginner habits of the first cities on top: seeing cards too cheaply,
 * hardly raising, and running from big bets (ai/psychology/habits.ts).
 */
export type TableStrength = 'easy' | 'hard'

export const TABLE_STRENGTHS: readonly TableStrength[] = ['easy', 'hard']

/** How tables played before there was a choice. */
export const DEFAULT_TABLE_STRENGTH: TableStrength = 'hard'

/** What an easy table adds to every character: the habits of a night in Lisbon, the first city. */
const EASY = { habits: 1, curiosity: KEEN }

/** One seat's character at this strength. Hard is the character it was given, untouched. */
export function profileAtStrength(profile: PsychProfile, strength: TableStrength): PsychProfile {
  return strength === 'easy' ? { ...profile, ...EASY } : profile
}

export const TABLE_STRENGTH_KEY = 'poker.tableStrength'

export function loadTableStrength(): TableStrength {
  return readEnum(TABLE_STRENGTH_KEY, TABLE_STRENGTHS, DEFAULT_TABLE_STRENGTH)
}

export function saveTableStrength(strength: TableStrength): void {
  writeString(TABLE_STRENGTH_KEY, strength)
}

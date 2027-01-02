import type { OpponentModelData } from '../ai/psychology/opponent-model'
import type { PsychProfile } from '../ai/psychology/profile'
import type { BotMemory } from '../ai/psychology/psych-bot'
import type { SavedEngine } from '../poker/game-engine'
import type { HandRecord, SavedLogger } from '../review/log'
import { readJSON, removeKey, writeJSON } from '../utils/storage'
import type { SavedRivalSession } from './rivals'

/**
 * The solo or pass-and-play table in progress. A phone closes a web app
 * whenever it likes, so the whole table is written after every move and the
 * app opens straight back onto it: same cards, same deck, same opponents in
 * the same mood. It is removed the moment the game is settled, so a buy-in
 * is never paid back twice.
 */
export interface SavedTable<Config> {
  config: Config
  engine: SavedEngine
  bots: { profile: PsychProfile; memory: BotMemory }[]
  /** What the bots have learned about everyone at the table. */
  reads: OpponentModelData
  rivals?: SavedRivalSession
  logger: SavedLogger | null
  lastHand: HandRecord | null
  session: { handsPlayed: number; netByPlayer: Record<string, number>; biggestPot: number }
}

export interface SavedGame<Config, Entry> {
  version: 1
  entry: Entry
  table: SavedTable<Config>
}

export const SAVED_GAME_KEY = 'poker.game'

export function saveGame<C, E>(entry: E, table: SavedTable<C>): void {
  writeJSON(SAVED_GAME_KEY, { version: 1, entry, table } satisfies SavedGame<C, E>)
}

export function clearSavedGame(): void {
  removeKey(SAVED_GAME_KEY)
}

/** The table to go back to, or null when there is none or it can't be read. */
export function loadSavedGame<C, E>(): SavedGame<C, E> | null {
  const raw = readJSON<SavedGame<C, E> | null>(SAVED_GAME_KEY, null)
  if (!raw || raw.version !== 1 || !raw.entry || !raw.table?.config) return null
  const { engine, bots, session } = raw.table
  if (!Array.isArray(engine?.players) || !Array.isArray(engine.deck) || !Array.isArray(bots) || !session) return null
  return raw
}

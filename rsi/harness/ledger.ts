import { appendFileSync, existsSync, readFileSync } from 'node:fs'

/** Append-only experiment ledger (JSONL). The only write path is appendFileSync; nothing rewrites or truncates. */

export type Decision = 'promote' | 'reject' | 'error'

export interface LedgerEntry {
  id: string
  parentId: string | null
  track: string
  round: number
  timestamp: string
  candidatePath: string
  candidateHash: string
  rungResults: Record<string, unknown>
  decision: Decision
  seedsUsed: number[]
  note: string
}

export const LEDGER_PATH = 'rsi/ledger.jsonl'

export function appendEntry(entry: LedgerEntry, path = LEDGER_PATH): void {
  // flag 'a' = append only; a failed write can never damage earlier lines.
  appendFileSync(path, JSON.stringify(entry) + '\n', { flag: 'a', encoding: 'utf8' })
}

export function readLedger(path = LEDGER_PATH): LedgerEntry[] {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as LedgerEntry)
}

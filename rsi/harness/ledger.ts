import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

/**
 * Append-only experiment ledger (JSONL) with a per-line hash chain.
 *
 * Each stored line carries `prevHash`: the sha256 (hex) of the previous line's
 * exact text (without the newline); the first line has `prevHash: null`.
 * Editing, deleting or reordering an earlier line breaks every later link.
 * readLedger verifies the chain and throws on a bad or partial line or a
 * duplicate id. The only write path is appendFileSync.
 */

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

export interface StoredEntry extends LedgerEntry {
  prevHash: string | null
}

export const LEDGER_PATH = 'rsi/ledger.jsonl'

export function hashLine(line: string): string {
  return createHash('sha256').update(line, 'utf8').digest('hex')
}

/** Parses and verifies ledger text. Throws loudly on any corruption. */
export function parseLedger(text: string): StoredEntry[] {
  if (text === '') return []
  if (!text.endsWith('\n')) throw new Error('ledger: partial last line (no trailing newline)')
  const lines = text.slice(0, -1).split('\n')
  const entries: StoredEntry[] = []
  const ids = new Set<string>()
  let prev: string | null = null
  lines.forEach((line, i) => {
    let parsed: StoredEntry
    try {
      parsed = JSON.parse(line) as StoredEntry
    } catch {
      throw new Error(`ledger: line ${i + 1} is not valid JSON`)
    }
    if (typeof parsed !== 'object' || parsed === null || typeof parsed.id !== 'string') {
      throw new Error(`ledger: line ${i + 1} is not an entry`)
    }
    if (parsed.prevHash !== prev) throw new Error(`ledger: hash chain broken at line ${i + 1}`)
    if (ids.has(parsed.id)) throw new Error(`ledger: duplicate id "${parsed.id}" at line ${i + 1}`)
    ids.add(parsed.id)
    entries.push(parsed)
    prev = hashLine(line)
  })
  return entries
}

/** True if `current` only adds whole lines after `pinned` (pinned is an exact prefix ending at a line boundary). */
export function onlyAppended(pinned: string, current: string): boolean {
  if (pinned === '') return true
  return pinned.endsWith('\n') && current.startsWith(pinned)
}

export function appendEntry(entry: LedgerEntry, path = LEDGER_PATH): void {
  const text = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const existing = parseLedger(text) // refuses to extend a corrupt ledger
  if (existing.some((e) => e.id === entry.id)) throw new Error(`ledger: duplicate id "${entry.id}"`)
  const lines = text === '' ? [] : text.slice(0, -1).split('\n')
  const prevHash = lines.length === 0 ? null : hashLine(lines[lines.length - 1])
  const stored: StoredEntry = { ...entry, prevHash }
  // flag 'a' = append only; a failed write can never damage earlier lines.
  appendFileSync(path, JSON.stringify(stored) + '\n', { flag: 'a', encoding: 'utf8' })
}

export function readLedger(path = LEDGER_PATH): StoredEntry[] {
  if (!existsSync(path)) return []
  return parseLedger(readFileSync(path, 'utf8'))
}

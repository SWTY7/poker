import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendEntry, readLedger, type LedgerEntry } from '../../rsi/harness/ledger'

const entry = (id: string): LedgerEntry => ({
  id,
  parentId: null,
  track: 't',
  round: 1,
  timestamp: '2026-01-01T00:00:00Z',
  candidatePath: 'c.ts',
  candidateHash: 'abc',
  rungResults: { r1: { mean: 1 } },
  decision: 'reject',
  seedsUsed: [1, 2],
  note: 'n',
})

describe('ledger', () => {
  let dir: string
  let path: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rsi-ledger-'))
    path = join(dir, 'ledger.jsonl')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('reads empty when missing', () => {
    expect(readLedger(path)).toEqual([])
  })
  it('a later append never alters earlier lines', () => {
    appendEntry(entry('a'), path)
    const before = readFileSync(path, 'utf8')
    appendEntry(entry('b'), path)
    const after = readFileSync(path, 'utf8')
    expect(after.startsWith(before)).toBe(true)
    expect(readLedger(path).map((e) => e.id)).toEqual(['a', 'b'])
  })
})

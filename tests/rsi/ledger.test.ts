import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendEntry, hashLine, onlyAppended, readLedger, type LedgerEntry } from '../../rsi/harness/ledger'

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
  it('chains lines by hash, first prevHash null', () => {
    appendEntry(entry('a'), path)
    appendEntry(entry('b'), path)
    const lines = readFileSync(path, 'utf8').trimEnd().split('\n')
    expect(JSON.parse(lines[0]).prevHash).toBeNull()
    expect(JSON.parse(lines[1]).prevHash).toBe(hashLine(lines[0]))
  })
  it('detects an edited earlier line', () => {
    appendEntry(entry('a'), path)
    appendEntry(entry('b'), path)
    writeFileSync(path, readFileSync(path, 'utf8').replace('"reject"', '"promote"'))
    expect(() => readLedger(path)).toThrow(/chain broken/)
  })
  it('detects a deleted earlier line', () => {
    appendEntry(entry('a'), path)
    appendEntry(entry('b'), path)
    appendEntry(entry('c'), path)
    const lines = readFileSync(path, 'utf8').split('\n')
    writeFileSync(path, [lines[0], lines[2], ''].join('\n'))
    expect(() => readLedger(path)).toThrow(/chain broken/)
  })
  it('throws on a partial or garbled line', () => {
    appendEntry(entry('a'), path)
    appendFileSync(path, '{"id":"b"')
    expect(() => readLedger(path)).toThrow(/partial/)
    appendFileSync(path, '\n')
    expect(() => readLedger(path)).toThrow(/not valid JSON/)
    expect(() => appendEntry(entry('c'), path)).toThrow()
  })
  it('rejects duplicate ids on append and on read', () => {
    appendEntry(entry('a'), path)
    expect(() => appendEntry(entry('a'), path)).toThrow(/duplicate/)
    const line = readFileSync(path, 'utf8').trimEnd()
    const dup = JSON.stringify({ ...JSON.parse(line), prevHash: hashLine(line) })
    appendFileSync(path, dup + '\n')
    expect(() => readLedger(path)).toThrow(/duplicate/)
  })
  it('onlyAppended allows growth and rejects rewrites', () => {
    expect(onlyAppended('', 'x\n')).toBe(true)
    expect(onlyAppended('a\n', 'a\nb\n')).toBe(true)
    expect(onlyAppended('a\n', 'a\n')).toBe(true)
    expect(onlyAppended('a\nb\n', 'a\n')).toBe(false)
    expect(onlyAppended('a\n', 'x\nb\n')).toBe(false)
    expect(onlyAppended('a\nb', 'a\nbc\n')).toBe(false)
  })
})

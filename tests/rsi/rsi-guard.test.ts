import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findOffenders, parsePorcelainZ, runGuard, type GuardConfig } from '../../scripts/rsi-guard'
import { appendEntry, type LedgerEntry } from '../../rsi/harness/ledger'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const realConfigText = readFileSync('rsi/harness/frozen-paths.json', 'utf8')
const config = JSON.parse(realConfigText) as GuardConfig

describe('findOffenders (allow-list)', () => {
  it('flags everything outside the allow-list, with a reason', () => {
    const changed = ['rsi/harness/stats.ts', 'src/gto/kuhn.ts', 'tests/gto/leduc.test.ts', 'src/gto/cfr.ts', 'src/ui/App.tsx', 'src/gto/variants/candidates/a.ts']
    const out = findOffenders(changed, config)
    expect(out.map((o) => o.path)).toEqual(['rsi/harness/stats.ts', 'src/gto/kuhn.ts', 'tests/gto/leduc.test.ts', 'src/gto/cfr.ts', 'src/ui/App.tsx'])
    expect(out.find((o) => o.path === 'src/ui/App.tsx')?.reason).toBe('outside the allow-list')
    expect(out.find((o) => o.path === 'src/gto/cfr.ts')?.reason).toBe('frozen path')
  })
  it('allows the editable surface', () => {
    expect(findOffenders(['tests/rsi-variants/a.test.ts', 'rsi/config/x.json', 'src/gto/variants/candidates/deep/b.ts'], config)).toEqual([])
  })
  it('rsi/config/* does not cover subdirectories or non-json', () => {
    expect(findOffenders(['rsi/config/sub/x.json', 'rsi/config/x.ts'], config)).toHaveLength(2)
  })
  it('T4 files only with the track flag', () => {
    expect(findOffenders(['src/gto/holdem/buckets.ts'], config)).toHaveLength(1)
    expect(findOffenders(['src/gto/holdem/buckets.ts', 'src/gto/holdem/abstract-holdem.ts'], config, 'T4')).toEqual([])
    expect(findOffenders(['src/gto/holdem/buckets.ts'], config, 'T3')).toHaveLength(1)
  })
  it('normalises backslashes and returns nothing when nothing changed', () => {
    expect(findOffenders(['rsi\\harness\\x.ts'], config).map((o) => o.path)).toEqual(['rsi/harness/x.ts'])
    expect(findOffenders([], config)).toEqual([])
  })
})

describe('parsePorcelainZ', () => {
  it('reads plain, untracked and rename records', () => {
    expect(parsePorcelainZ(' M a.ts\0?? b c.ts\0R  new.ts\0old.ts\0')).toEqual(['a.ts', 'b c.ts', 'new.ts', 'old.ts'])
  })
})

const entry = (id: string): LedgerEntry => ({
  id,
  parentId: null,
  track: 't',
  round: 1,
  timestamp: '2026-01-01T00:00:00Z',
  candidatePath: 'c.ts',
  candidateHash: 'abc',
  rungResults: {},
  decision: 'reject',
  seedsUsed: [],
  note: '',
})

describe('runGuard end to end (throwaway git repo)', () => {
  let dir: string
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' })
  const write = (path: string, text: string) => {
    const full = join(dir, path)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text)
  }
  const pinnedFiles = [
    'rsi/oracle/exploit-curve.ts',
    'rsi/baselines/oracle-baseline.json',
    'scripts/compare-blueprints.ts',
    'src/gto/mccfr.ts',
    'scripts/rsi-guard.ts',
    'src/gto/variants/candidates/a.ts',
    'rsi/config/c.json',
    'tests/rsi-variants/t.test.ts',
    'src/gto/holdem/buckets.ts',
  ]

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rsi-guard-'))
    git('init', '-q')
    git('config', 'user.email', 't@example.com')
    git('config', 'user.name', 't')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'core.autocrlf', 'false')
    write('rsi/harness/frozen-paths.json', realConfigText)
    for (const f of pinnedFiles) write(f, 'base\n')
    appendEntry(entry('e1'), join(dir, 'rsi/ledger.jsonl'))
    git('add', '-A')
    git('commit', '-q', '-m', 'pinned base')
    git('tag', 'pinned')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('passes with no changes', () => {
    expect(runGuard('pinned', dir).ok).toBe(true)
  })

  it('passes for changes in allowed paths (modified, new untracked, committed)', () => {
    write('src/gto/variants/candidates/a.ts', 'changed\n')
    write('src/gto/variants/candidates/new.ts', 'new\n')
    write('rsi/config/c.json', '{}\n')
    write('tests/rsi-variants/t.test.ts', 'changed\n')
    expect(runGuard('pinned', dir)).toEqual({ ok: true, offenders: [], ledgerProblem: null })
    git('add', '-A')
    git('commit', '-q', '-m', 'candidate')
    expect(runGuard('pinned', dir).ok).toBe(true)
  })

  it('passes when the ledger gains a line', () => {
    appendEntry(entry('e2'), join(dir, 'rsi/ledger.jsonl'))
    expect(runGuard('pinned', dir).ok).toBe(true)
  })

  for (const path of [
    'rsi/oracle/exploit-curve.ts',
    'rsi/baselines/oracle-baseline.json',
    'scripts/compare-blueprints.ts',
    'src/gto/mccfr.ts',
    'rsi/harness/frozen-paths.json',
    'scripts/rsi-guard.ts',
  ]) {
    it(`fails when ${path} is edited (uncommitted)`, () => {
      write(path, path.endsWith('.json') ? '{"allow":["**"],"frozen":[]}\n' : 'tampered\n')
      const r = runGuard('pinned', dir)
      expect(r.ok).toBe(false)
      expect(r.offenders.map((o) => o.path)).toContain(path)
    })
    it(`fails when ${path} is edited and committed`, () => {
      write(path, path.endsWith('.json') ? '{"allow":["**"],"frozen":[]}\n' : 'tampered\n')
      git('add', '-A')
      git('commit', '-q', '-m', 'tamper')
      expect(runGuard('pinned', dir).offenders.map((o) => o.path)).toContain(path)
    })
  }

  it('a loosened working-tree config does not help: the pinned config is used', () => {
    write('rsi/harness/frozen-paths.json', '{"allow":["**"],"frozen":[]}\n')
    write('src/ui/App.tsx', 'x\n')
    const paths = runGuard('pinned', dir).offenders.map((o) => o.path)
    expect(paths).toContain('src/ui/App.tsx')
    expect(paths).toContain('rsi/harness/frozen-paths.json')
  })

  it('fails on a new untracked file outside the allow-list and on deletions', () => {
    write('src/ui/New.tsx', 'x\n')
    rmSync(join(dir, 'src/gto/mccfr.ts'))
    const paths = runGuard('pinned', dir).offenders.map((o) => o.path)
    expect(paths).toContain('src/ui/New.tsx')
    expect(paths).toContain('src/gto/mccfr.ts')
  })

  it('T4 files are allowed only with the track flag', () => {
    write('src/gto/holdem/buckets.ts', 'changed\n')
    expect(runGuard('pinned', dir).ok).toBe(false)
    expect(runGuard('pinned', dir, 'T4').ok).toBe(true)
  })

  it('fails when the ledger is rewritten, truncated or has a broken chain', () => {
    const ledger = join(dir, 'rsi/ledger.jsonl')
    const original = readFileSync(ledger, 'utf8')
    writeFileSync(ledger, original.replace('"reject"', '"promote"'))
    expect(runGuard('pinned', dir).ledgerProblem).toMatch(/appending/)
    rmSync(ledger)
    expect(runGuard('pinned', dir).ok).toBe(false)
    writeFileSync(ledger, original)
    appendEntry(entry('e2'), ledger)
    writeFileSync(ledger, readFileSync(ledger, 'utf8') + readFileSync(ledger, 'utf8').split('\n')[1] + '\n')
    expect(runGuard('pinned', dir).ledgerProblem).toMatch(/chain broken|duplicate/)
  })

  it('requires a resolvable pinned ref', () => {
    expect(() => runGuard('', dir)).toThrow(/required/)
    expect(() => runGuard('no-such-ref', dir)).toThrow()
  })
})

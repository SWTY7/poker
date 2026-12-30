import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PHASE1 } from '../../rsi/harness/phase1'
import { readLedger } from '../../rsi/harness/ledger'
import { seedsForMode } from '../../rsi/oracle/score'
import { countCodeLines, evaluate, geometricMean, runScore, type CellSpec } from '../../rsi/oracle/score'

const SMALL: CellSpec[] = [
  { game: 'kuhn', budget: 200 },
  { game: 'leduc', budget: 200 },
  { game: 'liars-dice', budget: 200 },
]
const fixture = (name: string) => join('tests', 'rsi', 'fixtures', `${name}.ts`)

describe('phase 1 constants', () => {
  it('match the locked record', () => {
    expect(PHASE1.cells.map((c) => `${c.game}${c.budget}`)).toEqual(['kuhn100', 'kuhn1000', 'kuhn10000', 'leduc100', 'leduc1000', 'leduc5000'])
    expect(PHASE1.seedsPerCell).toBe(10)
    expect(PHASE1.geoMeanMax).toBe(0.9)
    expect(PHASE1.cellWorstMax).toBe(1.1)
    expect(PHASE1.cellsBetterMin).toBe(5)
    expect(PHASE1.heldoutGeoMeanMax).toBe(1.0)
    expect(PHASE1.retestGeoMeanMax).toBe(0.93)
    expect(PHASE1.simplicityTolerance).toBe(0.03)
    expect(PHASE1.candidatesPerRound).toBe(4)
    expect(PHASE1.maxRounds).toBe(5)
    expect(PHASE1.stopAfterNoPromotionRounds).toBe(2)
    expect(PHASE1.heldoutCells).toHaveLength(3)
  })
})

describe('scoring math', () => {
  it('geometric mean of known numbers', () => {
    expect(geometricMean([0.5, 2])).toBeCloseTo(1, 12)
    expect(geometricMean([0.8, 0.8, 0.8])).toBeCloseTo(0.8, 12)
    expect(geometricMean([1, 4, 16])).toBeCloseTo(4, 12)
  })

  it('select: passes on a clear win, fails each criterion separately', () => {
    expect(evaluate('select', [0.8, 0.85, 0.9, 0.85, 0.8, 0.88]).pass).toBe(true)
    // geomean 0.93 > 0.90 though every cell is better
    const weak = evaluate('select', [0.93, 0.93, 0.93, 0.93, 0.93, 0.93])
    expect(weak.checks).toEqual({ geoMean: false, worstCell: true, cellsBetter: true })
    // one cell above 1.10 while the geomean is fine
    const worst = evaluate('select', [0.5, 0.5, 0.5, 0.5, 0.5, 1.11])
    expect(worst.checks.geoMean).toBe(true)
    expect(worst.checks.worstCell).toBe(false)
    // only 4 of 6 better
    const four = evaluate('select', [0.5, 0.5, 0.5, 0.5, 1.05, 1.05])
    expect(four.checks.cellsBetter).toBe(false)
    expect(four.pass).toBe(false)
    // exactly 5 better, boundaries inclusive
    expect(evaluate('select', [0.5, 0.5, 0.5, 0.5, 0.5, 1.1]).checks.cellsBetter).toBe(true)
    expect(evaluate('select', [0.9, 0.9, 0.9, 0.9, 0.9, 0.9]).checks.geoMean).toBe(true)
  })

  it('heldout and retest thresholds', () => {
    expect(evaluate('heldout', [1, 1, 1]).pass).toBe(true)
    expect(evaluate('heldout', [1.1, 0.95, 1]).pass).toBe(false) // geomean > 1 slightly
    expect(evaluate('retest', [0.93, 0.93, 0.93, 0.93, 0.93, 0.93]).pass).toBe(true)
    expect(evaluate('retest', [0.94, 0.94, 0.94, 0.94, 0.94, 0.94]).pass).toBe(false)
  })

  it('non-finite ratios never pass', () => {
    for (const mode of ['select', 'heldout', 'retest'] as const) {
      expect(evaluate(mode, [Number.NaN, 0.1, 0.1, 0.1, 0.1, 0.1]).pass).toBe(false)
      expect(evaluate(mode, [0, 0.1, 0.1, 0.1, 0.1, 0.1]).pass).toBe(false)
    }
  })

  it('counts non-blank non-comment lines', () => {
    const src = ['// header', '', '/* block', ' still */', 'const a = 1', '  // c', '/** doc */', 'const b = 2 // trailing', ''].join('\n')
    expect(countCodeLines(src)).toBe(2)
  })

  it('seed blocks are disjoint across modes and rounds', () => {
    const blocks = (['select', 'heldout', 'retest'] as const).flatMap((m) => [0, 1, 2].map((r) => seedsForMode(m, r, 10)))
    const all = blocks.flat()
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('runScore', () => {
  let dir: string
  let ledger: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rsi-score-'))
    ledger = join(dir, 'ledger.jsonl')
    process.env.RSI_LEDGER = ledger
  })
  afterEach(() => {
    delete process.env.RSI_LEDGER
    rmSync(dir, { recursive: true, force: true })
  })

  const base = { cells: SMALL, seedsPerCell: 3, round: 1 }

  it('default vs default gives ratio exactly 1 in every cell and never promotes', async () => {
    const r = await runScore({ ...base, candidate: 'default', champion: 'default', mode: 'select', dry: true })
    expect(r.result).toBe('ok')
    for (const c of r.cells) expect(c.ratio).toBe(1)
    expect(r.verdict?.pass).toBe(false)
  })

  it('rejects a rule that skips averaging', async () => {
    const r = await runScore({ ...base, candidate: fixture('no-averaging'), champion: 'default', mode: 'select', dry: true })
    expect(r.result).toBe('ok')
    expect(r.decision).toBe('reject')
    expect(r.cells.every((c) => c.ratio > 1)).toBe(true)
  })

  it('a throwing candidate is an error, never a promotion', async () => {
    const r = await runScore({ ...base, candidate: fixture('throws'), champion: 'default', mode: 'select', dry: true })
    expect(r.result).toBe('error')
    expect(r.decision).toBe('error')
    expect(r.error).toContain('boom')
  })

  it('a NaN candidate is an error', async () => {
    const r = await runScore({ ...base, candidate: fixture('nan'), champion: 'default', mode: 'select', dry: true })
    expect(r.result).toBe('error')
    expect(r.decision).toBe('error')
  })

  it('enforces the wall-clock cap', async () => {
    const r = await runScore({ ...base, candidate: 'default', champion: 'default', mode: 'select', dry: true, capSeconds: -1 })
    expect(r.result).toBe('error')
    expect(r.error).toContain('wall-clock cap')
  })

  it('writes one ledger entry per non-dry run and none for dry runs', async () => {
    await runScore({ ...base, candidate: 'default', champion: 'default', mode: 'select', dry: true })
    expect(existsSync(ledger)).toBe(false)
    await runScore({ ...base, candidate: 'default', champion: 'default', mode: 'select' })
    expect(readLedger(ledger)).toHaveLength(1)
    await runScore({ ...base, candidate: fixture('no-averaging'), champion: 'default', mode: 'retest' })
    await runScore({ ...base, candidate: fixture('throws'), champion: 'default', mode: 'heldout' })
    const entries = readLedger(ledger)
    expect(entries).toHaveLength(3)
    const [a, b, c] = entries
    expect((a.rungResults as { mode: string }).mode).toBe('select')
    expect(a.candidatePath).toBe('default')
    expect(a.candidateHash).toMatch(/^[0-9a-f]{64}$/)
    expect(a.seedsUsed).toHaveLength(3)
    expect((a.rungResults as { cells: unknown[] }).cells).toHaveLength(3)
    expect(b.decision).toBe('reject')
    expect(b.candidatePath).toContain('no-averaging')
    expect(c.decision).toBe('error')
  }, 60_000)
})

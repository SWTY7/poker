import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { exploitability } from '../../src/gto/exploitability'
import type { Game } from '../../src/gto/game'
import { kuhn } from '../../src/gto/kuhn'
import { leduc } from '../../src/gto/leduc'
import { trainMccfr } from '../../src/gto/mccfr'
import type { UpdateRule } from '../../src/gto/variants/types'
import { createRng } from '../../src/utils/random'
import { PHASE1 } from '../harness/phase1'
import { appendEntry, LEDGER_PATH, type Decision } from '../harness/ledger'
import { seedsFor } from '../harness/panel'
import { liarsDice } from '../heldout/liars-dice'

/** Phase 1 scorer: pure math plus the runner behind scripts/rsi-score.ts. */

export type Mode = 'select' | 'heldout' | 'retest'

export interface CellSpec {
  game: string
  budget: number
}

export interface CellResult extends CellSpec {
  candidateMean: number
  championMean: number
  ratio: number
}

export interface Verdict {
  pass: boolean
  geoMean: number
  worstRatio: number
  cellsBetter: number
  checks: Record<string, boolean>
}

export function geometricMean(values: number[]): number {
  if (values.length === 0) return NaN
  let sum = 0
  for (const v of values) sum += Math.log(v)
  return Math.exp(sum / values.length)
}

/** Applies the locked criteria for the mode to per-cell ratios. NaN or non-positive ratios fail everything. */
export function evaluate(mode: Mode, ratios: number[]): Verdict {
  const valid = ratios.length > 0 && ratios.every((r) => Number.isFinite(r) && r > 0)
  const geoMean = valid ? geometricMean(ratios) : NaN
  const worstRatio = valid ? Math.max(...ratios) : NaN
  const cellsBetter = valid ? ratios.filter((r) => r < 1).length : 0
  const checks: Record<string, boolean> = {}
  if (mode === 'select') {
    checks.geoMean = valid && geoMean <= PHASE1.geoMeanMax
    checks.worstCell = valid && worstRatio <= PHASE1.cellWorstMax
    checks.cellsBetter = valid && cellsBetter >= PHASE1.cellsBetterMin
  } else if (mode === 'heldout') {
    checks.heldoutGeoMean = valid && geoMean <= PHASE1.heldoutGeoMeanMax
  } else {
    checks.retestGeoMean = valid && geoMean <= PHASE1.retestGeoMeanMax
  }
  return { pass: Object.values(checks).every(Boolean), geoMean, worstRatio, cellsBetter, checks }
}

/** Non-blank, non-comment source lines (// and block comments) for the simplicity rule. */
export function countCodeLines(source: string): number {
  let inBlock = false
  let count = 0
  for (const raw of source.split(/\r?\n/)) {
    let line = raw.trim()
    if (inBlock) {
      const end = line.indexOf('*/')
      if (end < 0) continue
      line = line.slice(end + 2).trim()
      inBlock = false
    }
    while (line.startsWith('/*')) {
      const end = line.indexOf('*/', 2)
      if (end < 0) {
        inBlock = true
        line = ''
        break
      }
      line = line.slice(end + 2).trim()
    }
    if (line === '' || line.startsWith('//')) continue
    count++
  }
  return count
}

const GAMES: Record<string, Game<unknown>> = {
  kuhn: kuhn as Game<unknown>,
  leduc: leduc as Game<unknown>,
  'liars-dice': liarsDice as Game<unknown>,
}

export type RuleFactory = (() => UpdateRule) | null // null = trainMccfr default with plus: true

export interface LoadedCandidate {
  label: string
  factory: RuleFactory
  sha256: string
  lines: number
}

const DEFAULT_SOURCE = 'src/gto/variants/default.ts'

export async function loadCandidate(spec: string): Promise<LoadedCandidate> {
  if (spec === 'default') {
    const source = readFileSync(DEFAULT_SOURCE, 'utf8')
    return { label: 'default', factory: null, sha256: sha256(source), lines: countCodeLines(source) }
  }
  const full = resolve(spec)
  if (!existsSync(full)) throw new Error(`candidate not found: ${spec}`)
  const source = readFileSync(full, 'utf8')
  const mod = (await import(/* @vite-ignore */ pathToFileURL(full).href)) as { default?: unknown }
  if (typeof mod.default !== 'function') throw new Error(`candidate ${spec} has no default export function`)
  return { label: spec, factory: mod.default as () => UpdateRule, sha256: sha256(source), lines: countCodeLines(source) }
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export class CapExceeded extends Error {}

function exploitOf(game: Game<unknown>, factory: RuleFactory, budget: number, seed: number): number {
  const options = factory === null ? { plus: true, rng: createRng(seed) } : { variant: factory(), rng: createRng(seed) }
  const { strategy } = trainMccfr(game, budget, options)
  const value = exploitability(game, strategy)
  if (!Number.isFinite(value)) throw new Error(`non-finite exploitability (budget ${budget}, seed ${seed})`)
  return value
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length

export interface ScoreOptions {
  candidate: string
  champion: string
  round: number
  mode: Mode
  dry?: boolean
  /** Test hooks. */
  cells?: CellSpec[]
  seedsPerCell?: number
  capSeconds?: number
  ledgerPath?: string
}

export interface ScoreResult {
  mode: Mode
  result: 'ok' | 'error'
  error?: string
  decision: Decision
  cells: CellResult[]
  verdict: Verdict | null
  seeds: number[]
  candidateLines: number
  championLines: number
  candidateSha256: string
  seconds: number
}

export function seedsForMode(mode: Mode, round: number, count: number): number[] {
  // Disjoint blocks per (panel, round, purpose): select = search/propose, heldout = heldout/propose, retest = search/retest.
  if (mode === 'select') return seedsFor('search', round, 'propose', count)
  if (mode === 'heldout') return seedsFor('heldout', round, 'propose', count)
  return seedsFor('search', round, 'retest', count)
}

export async function runScore(opts: ScoreOptions): Promise<ScoreResult> {
  const started = Date.now()
  const capSeconds = opts.capSeconds ?? Number(process.env.RSI_CAP_SECONDS ?? 600)
  const count = opts.seedsPerCell ?? PHASE1.seedsPerCell
  const specs = opts.cells ?? (opts.mode === 'heldout' ? PHASE1.heldoutCells : PHASE1.cells)
  const seeds = seedsForMode(opts.mode, opts.round, count)
  const cand = await loadCandidate(opts.candidate)
  const champ = await loadCandidate(opts.champion)

  const cells: CellResult[] = []
  let error: string | undefined
  try {
    const guard = () => {
      if ((Date.now() - started) / 1000 > capSeconds) throw new CapExceeded(`wall-clock cap ${capSeconds}s exceeded`)
    }
    for (const spec of specs) {
      const game = GAMES[spec.game]
      if (!game) throw new Error(`unknown game ${spec.game}`)
      const cValues: number[] = []
      const hValues: number[] = []
      for (const seed of seeds) {
        guard()
        cValues.push(exploitOf(game, cand.factory, spec.budget, seed))
        guard()
        hValues.push(exploitOf(game, champ.factory, spec.budget, seed))
      }
      const candidateMean = mean(cValues)
      const championMean = mean(hValues)
      cells.push({ ...spec, candidateMean, championMean, ratio: candidateMean / championMean })
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }

  const verdict = error === undefined ? evaluate(opts.mode, cells.map((c) => c.ratio)) : null
  const bad = verdict !== null && Number.isNaN(verdict.geoMean)
  if (bad && error === undefined) error = 'non-finite ratio (champion mean zero or NaN)'
  const failed = error !== undefined
  const decision: Decision = failed ? 'error' : verdict?.pass ? 'promote' : 'reject'
  const result: ScoreResult = {
    mode: opts.mode,
    result: failed ? 'error' : 'ok',
    error,
    decision,
    cells,
    verdict: failed ? null : verdict,
    seeds,
    candidateLines: cand.lines,
    championLines: champ.lines,
    candidateSha256: cand.sha256,
    seconds: (Date.now() - started) / 1000,
  }

  if (!opts.dry) {
    const ledgerPath = opts.ledgerPath ?? process.env.RSI_LEDGER ?? LEDGER_PATH
    appendEntry(
      {
        id: `phase1-${opts.mode}-r${opts.round}-${cand.sha256.slice(0, 8)}-${Date.now()}`,
        parentId: null,
        track: 'phase1',
        round: opts.round,
        timestamp: new Date().toISOString(),
        candidatePath: cand.label,
        candidateHash: cand.sha256,
        rungResults: {
          mode: opts.mode,
          champion: champ.label,
          championHash: champ.sha256,
          seedsBlock: { first: seeds[0], last: seeds[seeds.length - 1], count: seeds.length },
          cells,
          verdict: result.verdict,
          candidateLines: cand.lines,
          error: error ?? null,
        },
        decision,
        seedsUsed: seeds,
        note: `stage result for mode ${opts.mode}; a stage pass is recorded as 'promote' but final promotion needs select, heldout and retest all passing`,
      },
      ledgerPath,
    )
  }
  return result
}

export function formatResult(r: ScoreResult): string {
  const out: string[] = []
  for (const c of r.cells) {
    out.push(
      `${c.game.padEnd(10)} ${String(c.budget).padStart(6)}  cand ${c.candidateMean.toExponential(3)}  champ ${c.championMean.toExponential(3)}  ratio ${c.ratio.toFixed(4)}`,
    )
  }
  if (r.verdict) {
    out.push(
      `geomean ${r.verdict.geoMean.toFixed(4)}  worst ${r.verdict.worstRatio.toFixed(4)}  better ${r.verdict.cellsBetter}/${r.cells.length}`,
    )
    out.push(`checks ${JSON.stringify(r.verdict.checks)}`)
  }
  out.push(`candidate lines (non-blank, non-comment): ${r.candidateLines}  champion: ${r.championLines}`)
  out.push(r.result === 'error' ? `RESULT error: ${r.error}` : `VERDICT ${r.mode}: ${r.verdict?.pass ? 'PASS' : 'FAIL'}  (${r.seconds.toFixed(1)}s)`)
  return out.join('\n')
}

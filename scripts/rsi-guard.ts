import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { onlyAppended, parseLedger } from '../rsi/harness/ledger'

/**
 * RSI guard: the editable surface is an ALLOW-LIST. Anything changed versus
 * the pinned ref that the allow-list does not cover is an offender.
 *
 *   node scripts/run.mjs scripts/rsi-guard.ts <pinnedRef> [--track=T4]
 *
 * The pinned ref is required (no default). The config is read from the pinned
 * ref (`git show <ref>:rsi/harness/frozen-paths.json`), so editing the working
 * tree copy cannot loosen the rules; editing it is itself an offender. The
 * ledger rsi/ledger.jsonl may only gain lines versus the pinned ref, and its
 * hash chain must verify.
 *
 * Limit: the guard runs from the working tree, so run it from a trusted
 * checkout (or `git show <ref>:scripts/rsi-guard.ts`) when the candidate
 * author is untrusted.
 */

export interface GuardConfig {
  allow: string[]
  allowByTrack?: Record<string, string[]>
  appendOnly?: string[]
  /** Deny list: used only to explain an offender. */
  frozen: string[]
  exempt?: string[]
}

export interface Offender {
  path: string
  reason: string
}

export const CONFIG_PATH = 'rsi/harness/frozen-paths.json'

/** `**` matches across directories, `*` within one segment. */
function globToRegExp(glob: string): RegExp {
  const body = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '@@DOUBLESTAR@@')
    .replace(/\*/g, '[^/]*')
    .replace(/@@DOUBLESTAR@@/g, '.*')
  return new RegExp(`^${body}$`)
}

function matchesAny(path: string, globs: readonly string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(path))
}

/** Pure check: every changed path not covered by the allow-list (plus the track's extras) is an offender. */
export function findOffenders(changedPaths: readonly string[], config: GuardConfig, track?: string): Offender[] {
  const allow = [...config.allow, ...(track ? (config.allowByTrack?.[track] ?? []) : []), ...(config.appendOnly ?? [])]
  const unique = [...new Set(changedPaths.map((p) => p.replace(/\\/g, '/')))]
  return unique
    .filter((p) => !matchesAny(p, allow))
    .map((path) => {
      const frozen = matchesAny(path, config.frozen) && !matchesAny(path, config.exempt ?? [])
      return { path, reason: frozen ? 'frozen path' : 'outside the allow-list' }
    })
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
}

function splitZ(out: string): string[] {
  return out.split('\0').filter(Boolean)
}

/** Paths from `git status --porcelain -z`: records "XY path", and renames/copies are followed by the original path. */
export function parsePorcelainZ(out: string): string[] {
  const records = splitZ(out)
  const paths: string[] = []
  for (let i = 0; i < records.length; i++) {
    const rec = records[i]
    const status = rec.slice(0, 2)
    paths.push(rec.slice(3))
    if (status.includes('R') || status.includes('C')) {
      i++
      if (records[i] !== undefined) paths.push(records[i])
    }
  }
  return paths
}

export interface GuardResult {
  ok: boolean
  offenders: Offender[]
  ledgerProblem: string | null
}

export function runGuard(pinnedRef: string, cwd = process.cwd(), track?: string): GuardResult {
  if (!pinnedRef) throw new Error('rsi-guard: the pinned ref is required')
  git(cwd, ['rev-parse', '--verify', `${pinnedRef}^{commit}`]) // throws if it does not resolve
  const config = JSON.parse(git(cwd, ['show', `${pinnedRef}:${CONFIG_PATH}`])) as GuardConfig
  const tracked = splitZ(git(cwd, ['diff', '--name-only', '--no-renames', '-z', pinnedRef]))
  const status = parsePorcelainZ(git(cwd, ['status', '--porcelain', '-z', '--untracked-files=all']))
  const offenders = findOffenders([...tracked, ...status], config, track)

  let ledgerProblem: string | null = null
  for (const path of config.appendOnly ?? []) {
    let pinned = ''
    try {
      pinned = git(cwd, ['show', `${pinnedRef}:${path}`])
    } catch {
      pinned = '' // absent at the pinned ref
    }
    const file = join(cwd, path)
    const current = existsSync(file) ? readFileSync(file, 'utf8') : ''
    if (!onlyAppended(pinned, current)) {
      ledgerProblem = `${path} changed more than appending lines versus ${pinnedRef}`
      break
    }
    try {
      parseLedger(current)
    } catch (e) {
      ledgerProblem = `${path}: ${(e as Error).message}`
      break
    }
  }
  return { ok: offenders.length === 0 && ledgerProblem === null, offenders, ledgerProblem }
}

export default function main(args: string[]): void {
  const pinnedRef = args.find((a) => !a.startsWith('--'))
  const track = args.find((a) => a.startsWith('--track='))?.slice('--track='.length)
  if (!pinnedRef) {
    console.error('usage: rsi-guard.ts <pinnedRef> [--track=T4]   (the pinned ref is required)')
    process.exit(2)
  }
  const result = runGuard(pinnedRef, process.cwd(), track)
  if (!result.ok) {
    if (result.offenders.length > 0) {
      console.error(`Changed outside the editable surface vs ${pinnedRef}:\n${result.offenders.map((o) => `  ${o.path}  (${o.reason})`).join('\n')}`)
    }
    if (result.ledgerProblem) console.error(`Ledger: ${result.ledgerProblem}`)
    process.exit(1)
  }
  console.log(`rsi-guard: only the editable surface changed vs ${pinnedRef}`)
}

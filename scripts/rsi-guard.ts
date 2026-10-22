import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/**
 * Fails if anything frozen changed versus a base ref (default main).
 *
 *   npm run run -- scripts/rsi-guard.ts [baseRef]
 */

interface FrozenConfig {
  frozen: string[]
  exempt: string[]
}

/** `**` matches across directories, `*` within one segment. */
function globToRegExp(glob: string): RegExp {
  const body = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '@@DOUBLESTAR@@')
    .replace(/\*/g, '[^/]*')
    .replace(/@@DOUBLESTAR@@/g, '.*')
  return new RegExp(`^${body}$`)
}

/** Pure check: changed paths that match a frozen glob and no exempt glob. */
export function findOffenders(changedPaths: readonly string[], frozenGlobs: readonly string[], exemptGlobs: readonly string[] = []): string[] {
  const frozen = frozenGlobs.map(globToRegExp)
  const exempt = exemptGlobs.map(globToRegExp)
  return changedPaths.map((p) => p.replace(/\\/g, '/')).filter((p) => frozen.some((r) => r.test(p)) && !exempt.some((r) => r.test(p)))
}

function lines(cmd: string): string[] {
  return execSync(cmd, { encoding: 'utf8' })
    .split('\n')
    .map((l) => l.trimEnd())
    .filter(Boolean)
}

export default function main(args: string[]): void {
  const baseRef = args[0] ?? 'main'
  const config = JSON.parse(readFileSync('rsi/harness/frozen-paths.json', 'utf8')) as FrozenConfig
  const committed = lines(`git diff --name-only ${baseRef}...HEAD`)
  // porcelain lines are "XY path" (renames "XY old -> new"); take the final path.
  const working = lines('git status --porcelain').map((l) => l.slice(3).split(' -> ').pop() as string)
  const offenders = findOffenders([...new Set([...committed, ...working])], config.frozen, config.exempt)
  if (offenders.length > 0) {
    console.error(`Frozen paths changed vs ${baseRef}:\n${offenders.map((o) => `  ${o}`).join('\n')}`)
    process.exit(1)
  }
  console.log(`rsi-guard: no frozen paths changed vs ${baseRef}`)
}

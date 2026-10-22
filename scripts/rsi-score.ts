import { formatResult, runScore, type Mode } from '../rsi/oracle/score'

/**
 * RSI Phase 1 scorer.
 *
 *   node scripts/run.mjs scripts/rsi-score.ts --candidate <path|default> --champion <path|default> \
 *     --round N --mode select|heldout|retest [--dry]
 *
 * Env: RSI_CAP_SECONDS (default 600), RSI_LEDGER (default rsi/ledger.jsonl).
 */

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}

export default async function main(args: string[]): Promise<void> {
  const candidate = flag(args, 'candidate')
  const champion = flag(args, 'champion')
  const round = Number(flag(args, 'round'))
  const mode = flag(args, 'mode') as Mode | undefined
  if (!candidate || !champion || !Number.isInteger(round) || round < 0 || !mode || !['select', 'heldout', 'retest'].includes(mode)) {
    console.error('usage: rsi-score.ts --candidate <path|default> --champion <path|default> --round N --mode select|heldout|retest [--dry]')
    process.exitCode = 2
    return
  }
  const result = await runScore({ candidate, champion, round, mode, dry: args.includes('--dry') })
  console.log(formatResult(result))
  if (result.result === 'error') process.exitCode = 1
}

import { readFileSync } from 'node:fs'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import { lbr } from '../rsi/oracle/lbr'

/**
 * Local best response estimate of a heads-up blueprint's exploitability.
 *
 *   node scripts/run.mjs scripts/rsi-lbr.ts <blueprint.json> [hands=5000] [seed=1]
 */
export default function main(args: string[]): void {
  const [path, handsArg, seedArg] = args
  if (!path) throw new Error('usage: rsi-lbr <blueprint.json> [hands=5000] [seed=1]')
  const hands = Number(handsArg ?? 5000)
  const seed = Number(seedArg ?? 1)
  const file = JSON.parse(readFileSync(path, 'utf-8')) as BlueprintFile
  const started = Date.now()
  const r = lbr(file, { hands, seed })
  const secs = (Date.now() - started) / 1000
  console.log(`LBR ${path}: ${r.bb100.toFixed(1)} +/- ${r.se.toFixed(1)} bb/100 over ${r.hands} deals (${2 * r.hands} games)`)
  console.log(`missing keys ${r.missingKeys}/${r.lookups} (${((100 * r.missingKeys) / Math.max(1, r.lookups)).toFixed(2)}%)`)
  console.log(`wall time ${secs.toFixed(1)}s (${((secs / r.hands) * 1000).toFixed(1)}s per 1000 deals)`)
}

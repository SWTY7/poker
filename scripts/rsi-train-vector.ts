import { writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { DEFAULT_HOLDEM, type HoldemOptions } from '../src/gto/holdem/abstract-holdem'
import { encodeBlueprint } from '../src/gto/holdem/blueprint'
import { bucketCacheSize } from '../src/gto/holdem/buckets'
import { buildPublicTree, trainVectorCfr } from '../src/gto/holdem/vector-cfr'

/**
 * Vector CFR+ trainer wrapper for the RSI experiment.
 *
 *   node scripts/run.mjs scripts/rsi-train-vector.ts <seconds|Nit> <stack> <outFile> [seed=20260919] [buckets=8]
 *
 * The budget is either wall-time seconds or an iteration count written as
 * e.g. `830it` (fair when several runs share the CPU). Trains and writes a BlueprintFile that BlueprintBot
 * can load. Keys with fewer than one visit are dropped, as in rsi-train-holdem.
 */
const MIN_VISITS = 1

export default async function main(args: string[]): Promise<void> {
  const byIterations = /^\d+it$/.test(args[0] ?? '')
  const budget = byIterations ? Number(args[0].slice(0, -2)) : Number(args[0])
  const stack = Number(args[1])
  const outFile = args[2]
  const seed = args[3] ? Number(args[3]) : 20260919
  const buckets = args[4] ? Number(args[4]) : DEFAULT_HOLDEM.buckets
  if (!(budget > 0) || !(stack > 0) || !outFile || !(buckets > 0)) {
    throw new Error('usage: rsi-train-vector.ts <seconds|Nit> <stack> <outFile> [seed] [buckets]')
  }
  const forbidden = resolve('src', 'gto', 'holdem') + sep
  if ((resolve(outFile) + sep).startsWith(forbidden)) {
    throw new Error(`refusing to write under src/gto/holdem/: ${outFile}`)
  }

  const options: HoldemOptions = { ...DEFAULT_HOLDEM, stack, buckets, cardAbstraction: 'bucket' }
  const tree = buildPublicTree(options)
  console.log(
    `vector CFR+ ${byIterations ? `${budget} iterations` : `${budget}s`} at ${stack}bb, ${options.buckets} buckets, seed ${seed} -> ${outFile}; ` +
      `public tree ${tree.nodeCount} nodes (${tree.decisionCount} decisions)`,
  )
  const started = Date.now()
  const result = trainVectorCfr(options, {
    ...(byIterations ? { iterations: budget } : { seconds: budget }),
    seed,
    onProgress: (iteration, elapsed) => {
      if (iteration % 100 === 0) console.log(`  ${iteration} iterations, ${elapsed.toFixed(0)}s`)
    },
  })
  const wall = (Date.now() - started) / 1000

  const kept = new Map([...result.strategy].filter(([key]) => (result.visits.get(key) ?? 0) >= MIN_VISITS))
  const json = JSON.stringify(encodeBlueprint(kept, options, result.iterations))
  writeFileSync(outFile, json)

  console.log(`  ${result.iterations} iterations (${(result.iterations / wall).toFixed(2)}/s)`)
  console.log(`  ${result.strategy.size} keys reached, ${kept.size} kept`)
  console.log(`  ${bucketCacheSize()} boards bucketed and cached`)
  console.log(`  ${(json.length / 1024).toFixed(0)} KB written; wall time ${wall.toFixed(1)}s`)
}

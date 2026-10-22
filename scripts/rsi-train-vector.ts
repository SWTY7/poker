import { writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { DEFAULT_HOLDEM, type HoldemOptions } from '../src/gto/holdem/abstract-holdem'
import { encodeBlueprint } from '../src/gto/holdem/blueprint'
import { bucketCacheSize } from '../src/gto/holdem/buckets'
import { buildPublicTree, trainVectorCfr } from '../src/gto/holdem/vector-cfr'

/**
 * Vector CFR+ trainer wrapper for the RSI experiment.
 *
 *   node scripts/run.mjs scripts/rsi-train-vector.ts <seconds> <stack> <outFile> [seed=20260919]
 *
 * Trains for a wall-time budget and writes a BlueprintFile that BlueprintBot
 * can load. Keys with fewer than one visit are dropped, as in rsi-train-holdem.
 */
const MIN_VISITS = 1

export default async function main(args: string[]): Promise<void> {
  const seconds = Number(args[0])
  const stack = Number(args[1])
  const outFile = args[2]
  const seed = args[3] ? Number(args[3]) : 20260919
  if (!(seconds > 0) || !(stack > 0) || !outFile) {
    throw new Error('usage: rsi-train-vector.ts <seconds> <stack> <outFile> [seed]')
  }
  const forbidden = resolve('src', 'gto', 'holdem') + sep
  if ((resolve(outFile) + sep).startsWith(forbidden)) {
    throw new Error(`refusing to write under src/gto/holdem/: ${outFile}`)
  }

  const options: HoldemOptions = { ...DEFAULT_HOLDEM, stack, cardAbstraction: 'bucket' }
  const tree = buildPublicTree(options)
  console.log(
    `vector CFR+ ${seconds}s at ${stack}bb, ${options.buckets} buckets, seed ${seed} -> ${outFile}; ` +
      `public tree ${tree.nodeCount} nodes (${tree.decisionCount} decisions)`,
  )
  const started = Date.now()
  const result = trainVectorCfr(options, {
    seconds,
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

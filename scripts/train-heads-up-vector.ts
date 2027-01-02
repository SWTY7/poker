import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { DEFAULT_HOLDEM } from '../src/gto/holdem/abstract-holdem'
import { encodeBlueprint } from '../src/gto/holdem/blueprint'
import { trainVectorCfr } from '../src/gto/holdem/vector-cfr'
import { decodeSnapshot, encodeSnapshot } from '../src/gto/holdem/vector-cfr-checkpoint'

/**
 * Trains one heads-up blueprint with vector CFR+, saving as it goes.
 *
 *   node scripts/run.mjs scripts/train-heads-up-vector.ts <iterations> <stack> <outFile> [seed=20260919]
 *
 * The training state goes to `<outFile>.ckpt` every 100 iterations. Run the
 * same command again after a stop and it carries on from there, to the same
 * file an unbroken run writes. It never writes into src/gto/holdem: a file is
 * copied there by hand once it has passed its test.
 */
const SNAPSHOT_EVERY = 100
/** Keys never reached by their own player carry no strategy, so they are left out. */
const MIN_VISITS = 1

function writeWhole(path: string, data: string | Uint8Array): void {
  writeFileSync(`${path}.tmp`, data)
  renameSync(`${path}.tmp`, path)
}

export default function main(args: string[]): void {
  const iterations = Number(args[0])
  const stack = Number(args[1])
  const outFile = args[2]
  const seed = Number(args[3] ?? 20260919)
  if (!(Number.isInteger(iterations) && iterations > 0) || !(stack > 0) || !outFile || !Number.isInteger(seed)) {
    throw new Error('usage: train-heads-up-vector.ts <iterations> <stack> <outFile> [seed]')
  }
  if (resolve(outFile).startsWith(resolve('src', 'gto', 'holdem') + sep)) {
    throw new Error(`refusing to write under src/gto/holdem/: ${outFile}`)
  }

  const options = { stack, buckets: DEFAULT_HOLDEM.buckets, betCap: DEFAULT_HOLDEM.betCap }
  const checkpoint = `${outFile}.ckpt`
  const resume = existsSync(checkpoint) ? decodeSnapshot(readFileSync(checkpoint)) : undefined
  const from = resume?.iteration ?? 0
  console.log(`vector CFR+ to ${iterations} iterations at ${stack}bb, seed ${seed}, from ${from} -> ${outFile}`)

  const started = Date.now()
  const result = trainVectorCfr(options, {
    iterations,
    seed,
    resume,
    snapshotEvery: SNAPSHOT_EVERY,
    onSnapshot: (snapshot) => {
      writeWhole(checkpoint, encodeSnapshot(snapshot))
      console.log(`  ${snapshot.iteration} iterations saved, ${((Date.now() - started) / 1000).toFixed(0)}s`)
    },
  })

  const kept = new Map([...result.strategy].filter(([key]) => (result.visits.get(key) ?? 0) >= MIN_VISITS))
  const json = JSON.stringify(encodeBlueprint(kept, options, result.iterations))
  writeWhole(outFile, json)
  const wall = (Date.now() - started) / 1000
  console.log(`  ${kept.size} of ${result.strategy.size} keys kept, ${json.length} bytes`)
  console.log(`DONE ${result.iterations} iterations; this process did ${result.iterations - from} in ${wall.toFixed(0)}s`)
}

import { writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { abstractHoldem, DEFAULT_HOLDEM, type HoldemOptions } from '../src/gto/holdem/abstract-holdem'
import { encodeBlueprint } from '../src/gto/holdem/blueprint'
import { trainMccfr } from '../src/gto/mccfr'
import { createLazyDiscountRule } from '../src/gto/variants/lazy-discount'
import type { UpdateRule } from '../src/gto/variants/types'
import { bucketCacheSize } from '../src/gto/holdem/buckets'
import { createRng } from '../src/utils/random'

/**
 * Phase 2 trainer wrapper for the RSI experiment.
 *
 *   node scripts/run.mjs scripts/rsi-train-holdem.ts <default|lazy|path/to/candidate.ts> <iterations> <stack> <outFile> [seed]
 *
 * A candidate path is a module whose default export creates an UpdateRule
 * (the Phase 1 candidate format); it runs eagerly, and its visits are counted
 * by a wrapper around accumulateAverage.
 *
 * Same options as train-blueprint.ts. Both arms keep an information set only
 * if it was reached on at least one opponent pass (visits >= 1), which is what
 * the MIN_WEIGHT = 1 filter means for the default rule (weight == visits).
 */
const MIN_VISITS = 1

export default async function main(args: string[]): Promise<void> {
  const arm = args[0]
  const iterations = Number(args[1])
  const stack = Number(args[2])
  const outFile = args[3]
  if (!arm || !(iterations > 0) || !(stack > 0) || !outFile) {
    throw new Error('usage: rsi-train-holdem.ts <default|lazy|candidate.ts> <iterations> <stack> <outFile> [seed]')
  }
  const forbidden = resolve('src', 'gto', 'holdem') + sep
  if ((resolve(outFile) + sep).startsWith(forbidden)) {
    throw new Error(`refusing to write under src/gto/holdem/: ${outFile}`)
  }

  const options: HoldemOptions = {
    ...DEFAULT_HOLDEM,
    stack,
    cardAbstraction: 'bucket',
  }
  console.log(`training ${arm} ${iterations} iterations at ${stack}bb, ${options.buckets} buckets -> ${outFile}`)
  const started = Date.now()
  const game = abstractHoldem(options)
  const rng = createRng(args[4] ? Number(args[4]) : 20260919)

  let visitsOf: (key: string) => number
  let result: ReturnType<typeof trainMccfr>
  if (arm === 'default') {
    result = trainMccfr(game, iterations, { rng, plus: true })
    visitsOf = (key) => result.weight.get(key) ?? 0
  } else if (arm !== 'lazy') {
    const mod = (await import(/* @vite-ignore */ pathToFileURL(resolve(arm)).href)) as { default: () => UpdateRule }
    const rule = mod.default()
    const visits = new Map<object, number>()
    const inner = rule.accumulateAverage.bind(rule)
    rule.accumulateAverage = (node, strategy, t) => {
      inner(node, strategy, t)
      visits.set(node, (visits.get(node) ?? 0) + 1)
    }
    const byKey = new Map<string, number>()
    const innerFinish = rule.finish?.bind(rule)
    rule.finish = (nodes, n) => {
      innerFinish?.(nodes, n)
      for (const [key, node] of nodes) byKey.set(key, visits.get(node) ?? 0)
    }
    result = trainMccfr(game, iterations, { rng, variant: rule })
    visitsOf = (key) => byKey.get(key) ?? 0
  } else {
    const rule = createLazyDiscountRule()
    const byKey = new Map<string, number>()
    const inner = rule.finish!
    rule.finish = (nodes, n) => {
      inner(nodes, n)
      for (const [key, node] of nodes) byKey.set(key, rule.visits.get(node) ?? 0)
    }
    result = trainMccfr(game, iterations, { rng, variant: rule })
    visitsOf = (key) => byKey.get(key) ?? 0
  }
  const trained = (Date.now() - started) / 1000

  const kept = new Map([...result.strategy].filter(([key]) => visitsOf(key) >= MIN_VISITS))
  const json = JSON.stringify(encodeBlueprint(kept, options, iterations))
  writeFileSync(outFile, json)

  console.log(`  ${result.nodeCount} information sets reached, ${kept.size} kept`)
  console.log(`  ${bucketCacheSize()} boards bucketed and cached`)
  console.log(`  ${(json.length / 1024).toFixed(0)} KB written; wall time ${trained.toFixed(1)}s`)
}

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { kuhn } from '../src/gto/kuhn'
import { leduc } from '../src/gto/leduc'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import { cfrTrainer, exploitCurve, mccfrTrainer, SEEDS, type Curve, type Trainer } from '../rsi/oracle/exploit-curve'
import { pushFoldScore } from '../rsi/oracle/pushfold'
import { createDcfrRule } from '../src/gto/variants/reference/dcfr'
import { createLinearRule } from '../src/gto/variants/reference/linear'

/**
 * RSI oracle rung. Writes rsi/baselines/oracle-baseline.json.
 *
 *   node scripts/run.mjs scripts/rsi-oracle.ts [outfile]
 */

const BUDGETS = { kuhn: [100, 1000, 10000], leduc: [100, 1000, 5000] }

const CONFIGS: { name: string; trainer: Trainer; sampled: boolean }[] = [
  { name: 'cfr-plus-false', trainer: cfrTrainer({ plus: false, linearAveraging: false }), sampled: false },
  { name: 'cfr-plus-true', trainer: cfrTrainer({ plus: true, linearAveraging: false }), sampled: false },
  { name: 'cfr-plus-linear', trainer: cfrTrainer({ plus: true, linearAveraging: true }), sampled: false },
  { name: 'mccfr-plus-false', trainer: mccfrTrainer({ plus: false }), sampled: true },
  { name: 'mccfr-plus-true', trainer: mccfrTrainer({ plus: true }), sampled: true },
  { name: 'mccfr-dcfr-1.5-0-2', trainer: mccfrTrainer({ variant: () => createDcfrRule(1.5, 0, 2) }), sampled: true },
  { name: 'mccfr-linear', trainer: mccfrTrainer({ variant: () => createLinearRule(false) }), sampled: true },
]

export default function main(args: string[]): void {
  const out = args[0] ?? 'rsi/baselines/oracle-baseline.json'
  const started = Date.now()
  const configs: Record<string, Record<string, Curve & { seconds: number }>> = {}

  for (const config of CONFIGS) {
    configs[config.name] = {}
    for (const [name, game, budgets] of [
      ['kuhn', kuhn, BUDGETS.kuhn],
      ['leduc', leduc, BUDGETS.leduc],
    ] as const) {
      const t0 = Date.now()
      const curve = exploitCurve(game, config.trainer, [...budgets], { sampled: config.sampled })
      const seconds = (Date.now() - t0) / 1000
      configs[config.name][name] = { ...curve, seconds }
      const row = curve.points.map((p) => `${p.budget}:${p.mean.toExponential(3)}`).join('  ')
      console.log(`${config.name.padEnd(18)} ${name.padEnd(6)} ${row}  (${seconds.toFixed(1)}s)`)
    }
  }

  const blueprint = JSON.parse(readFileSync('src/gto/holdem/blueprint-10.json', 'utf8')) as BlueprintFile
  const pushfold = pushFoldScore(blueprint)
  console.log('pushfold blueprint-10', JSON.stringify(pushfold))

  const result = {
    note: 'exploitability in chips per hand (src/gto/exploitability.ts); sampled configs average over seeds, deterministic ones use a single run',
    seeds: SEEDS,
    budgets: BUDGETS,
    configs,
    pushfold: { 'blueprint-10': pushfold },
  }
  mkdirSync('rsi/baselines', { recursive: true })
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
  console.log(`wrote ${out} in ${((Date.now() - started) / 1000).toFixed(1)}s`)
}

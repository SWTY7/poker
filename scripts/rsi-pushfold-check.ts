import { readFileSync } from 'node:fs'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import { pushFoldScore } from '../rsi/oracle/pushfold'

/**
 * Push/fold agreement of one or more 10 bb blueprint files against the exact
 * solver (the oracle drift detector). Phase 2 record, section 3: agreement may
 * not drop by more than 0.02 between the two arms.
 *
 *   node scripts/run.mjs scripts/rsi-pushfold-check.ts <blueprint> [<blueprint> ...]
 */
export default function main(args: string[]): void {
  for (const path of args) {
    const score = pushFoldScore(JSON.parse(readFileSync(path, 'utf-8')) as BlueprintFile)
    console.log(path.split('/').pop(), JSON.stringify(score))
  }
}

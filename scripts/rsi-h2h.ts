import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { HoldemEngine } from '../src/poker/game-engine'
import { buildObservation } from '../src/ai/observation'
import type { Agent } from '../src/ai/agent'
import { HeuristicBot } from '../src/ai/heuristic-bot'
import { BlueprintBot } from '../src/gto/holdem/blueprint-bot'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import { createRng } from '../src/utils/random'
import { appendEntry } from '../rsi/harness/ledger'
import { seedRange } from '../rsi/harness/panel'

/**
 * Phase 2b, head-to-head only (docs/decisions/2026-10-23-rsi-phase2.md section 3).
 *
 *   node scripts/run.mjs scripts/rsi-h2h.ts <blueprintA> <blueprintB> <first|retest> [pairs=12000] [--dry]
 *
 * A is the default-rule blueprint, B the candidate. Duplicate scoring: each
 * deal seed is played with B in both seats. Reports B minus A in bb/100 with a
 * one-sided 95% lower bound. Pass: mean >= 10 and lower bound > 0. Deal seeds
 * come from disjoint panel ranges ('first' = search/round 100/propose,
 * 'retest' = search/round 100/retest), so the retest seeds are fresh.
 */

const BIG_BLIND = 10
const MIN_MARGIN = 10
const Z_ONE_SIDED_05 = 1.6448536269514722

function playHand(a: Agent, b: Agent, stack: number, seed: number): number {
  const players = [
    { id: 'p0', name: 'P0', stack },
    { id: 'p1', name: 'P1', stack },
  ]
  const engine = new HoldemEngine(players, { smallBlind: BIG_BLIND / 2, bigBlind: BIG_BLIND, ante: 0 }, createRng(seed))
  const agents: Record<string, Agent> = { p0: a, p1: b }
  engine.startHand()
  let guard = 0
  while (engine.state.handInProgress) {
    if (guard++ > 400) throw new Error('hand never finished')
    const actor = engine.state.players[engine.state.currentPlayerIndex]
    engine.act(agents[actor.id].decideAction(buildObservation(engine, actor.id)))
  }
  return (engine.state.players[0].stack - stack) / BIG_BLIND
}

function sha(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export default function main(args: string[]): void {
  const dry = args.includes('--dry')
  const rest = args.filter((a) => a !== '--dry')
  const [pathA, pathB, stage] = rest
  const pairs = Number(rest[3] ?? 12_000)
  if (!pathA || !pathB || (stage !== 'first' && stage !== 'retest')) {
    throw new Error('usage: rsi-h2h <blueprintA> <blueprintB> <first|retest> [pairs] [--dry]')
  }
  const fileA = JSON.parse(readFileSync(pathA, 'utf-8')) as BlueprintFile
  const fileB = JSON.parse(readFileSync(pathB, 'utf-8')) as BlueprintFile
  if (fileA.options.stack !== fileB.options.stack) throw new Error('stack depths differ')
  const stack = fileA.options.stack * BIG_BLIND

  const botA = new BlueprintBot(fileA, { fallback: new HeuristicBot(createRng(9)), rng: createRng(9) })
  const botB = new BlueprintBot(fileB, { fallback: new HeuristicBot(createRng(9)), rng: createRng(9) })

  const { start } = seedRange('search', 100, stage === 'first' ? 'propose' : 'retest')
  console.log(`h2h ${stage}: B=${pathB} vs A=${pathA}, ${pairs} pairs at ${fileA.options.stack}bb, seeds ${start}..${start + pairs - 1}`)

  const diffs: number[] = []
  const started = Date.now()
  for (let i = 0; i < pairs; i++) {
    const seed = start + i
    diffs.push(playHand(botB, botA, stack, seed) - playHand(botA, botB, stack, seed))
    if ((i + 1) % 2000 === 0) {
      console.log(`  ${i + 1}/${pairs} pairs, ${((Date.now() - started) / 1000).toFixed(0)}s`)
    }
  }
  const mean = diffs.reduce((s, d) => s + d, 0) / pairs
  const variance = diffs.reduce((s, d) => s + (d - mean) ** 2, 0) / (pairs - 1)
  const sd = Math.sqrt(variance)
  const rate = (mean / 2) * 100
  const se = (sd / Math.sqrt(pairs) / 2) * 100
  const lower = rate - Z_ONE_SIDED_05 * se
  const pass = rate >= MIN_MARGIN && lower > 0

  console.log(`B minus A: ${rate >= 0 ? '+' : ''}${rate.toFixed(2)} +/- ${se.toFixed(2)} bb/100 (per-pair SD ${(sd / 2 * 100).toFixed(0)} bb/100)`)
  console.log(`one-sided 95% lower bound ${lower.toFixed(2)}; margin needed ${MIN_MARGIN}`)
  console.log(`VERDICT ${stage}: ${pass ? 'PASS' : 'FAIL'}  (${((Date.now() - started) / 1000).toFixed(0)}s)`)

  if (!dry) {
    appendEntry({
      id: `phase2-h2h-${stage}-${sha(pathB).slice(0, 8)}-${Date.now()}`,
      parentId: null,
      track: 'phase2',
      round: 100,
      timestamp: new Date().toISOString(),
      candidatePath: pathB,
      candidateHash: sha(pathB),
      rungResults: {
        mode: `h2h-${stage}`,
        championPath: pathA,
        championHash: sha(pathA),
        stackBb: fileA.options.stack,
        pairs,
        meanBb100: rate,
        seBb100: se,
        lowerBound95OneSided: lower,
        minMargin: MIN_MARGIN,
        seedsBlock: { first: start, last: start + pairs - 1, count: pairs },
        verdict: pass ? 'PASS' : 'FAIL',
      },
      decision: pass ? 'promote' : 'reject',
      seedsUsed: [start, start + pairs - 1],
      note: `stage result for h2h ${stage}; seedsUsed holds first and last seed of a contiguous block`,
    })
  }
}

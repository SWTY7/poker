import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { HoldemEngine } from '../src/poker/game-engine'
import { toCardInts, type CardInt } from '../src/poker/fast/cards'
import { cardToString } from '../src/poker/card'
import type { PokerAction } from '../src/poker/game-state'
import { buildObservation } from '../src/ai/observation'
import type { Agent } from '../src/ai/agent'
import { HeuristicBot } from '../src/ai/heuristic-bot'
import { PsychBot, firstAnswer, type Fundamentals } from '../src/ai/psychology/psych-bot'
import { OpponentModel, actionContext, showdownOf } from '../src/ai/psychology/opponent-model'
import { CAST, randomizeProfile } from '../src/ai/psychology/profile'
import { BlueprintBot } from '../src/gto/holdem/blueprint-bot'
import { BlueprintSetBot } from '../src/gto/holdem/blueprint-set'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import { MultiwayPreflopBook } from '../src/gto/holdem/preflop-multiway-bot'
import type { MultiwayStrategyFile } from '../src/gto/holdem/preflop-multiway'
import { fullRange } from '../src/math/range'
import { quickEquity } from '../src/math/equity'
import { createRng } from '../src/utils/random'

/**
 * Two heads-up blueprints against each other, and the real bots that use them
 * (docs/decisions/2027-01-01-heads-up-vector-cfr.md). Duplicate scoring: each
 * deal is played with B in both seats, and stacks start at the depth every hand.
 *
 *   node scripts/run.mjs scripts/heads-up-compare.ts h2h   <fileA> <fileB> <firstSeed> <pairs> <outDir> [part/parts] [depth]
 *   node scripts/run.mjs scripts/heads-up-compare.ts bots  <dirA> <newFile> <firstSeed> <tables> <outDir> [part/parts]
 *   node scripts/run.mjs scripts/heads-up-compare.ts sum   <outDir>
 *   node scripts/run.mjs scripts/heads-up-compare.ts hands <dirA> <newFile> <firstSeed> <hands>
 *
 * `part/parts` (from 0) splits the work over processes: the work is cut into
 * blocks that each start from their own seeds, so the split does not change
 * the result. `dirA` holds today's four files; B's set is those with the depth
 * of `newFile` replaced. Writes nothing but its own block files to outDir.
 */
const BIG_BLIND = 10
const Z_ONE_SIDED_05 = 1.6448536269514722
const BLOCK = 1000
const PAIRS_PER_TABLE = 50
const DEPTHS = [10, 20, 40, 75]

interface Seat {
  /** Stays with the bot when the two swap seats: the reads are kept per id, as in the game. */
  id: string
  agent: Agent
  /** Real bots only: what they fold and shove with. */
  tally?: Tally
}

interface Tally {
  decisions: number
  folds: number
  /** Folds to a bet with at least 80% equity against a random hand. */
  strongFolds: number
  allIns: number
  /** Bets or raises all-in with at most 35% equity against a random hand. */
  weakAllIns: number
}

const emptyTally = (): Tally => ({ decisions: 0, folds: 0, strongFolds: 0, allIns: 0, weakAllIns: 0 })

interface Block {
  mode: 'h2h' | 'bots'
  block: number
  label: string
  /** B minus A for each pair, in big blinds over its two hands. */
  diffs: number[]
  a?: Tally
  b?: Tally
}

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf-8')) as T

function equityVsRandom(engine: HoldemEngine, playerIndex: number): number {
  const hole = toCardInts(engine.state.players[playerIndex].holeCards) as [CardInt, CardInt]
  return quickEquity(hole, fullRange(), toCardInts(engine.state.communityCards), { samples: 300, rng: createRng(1) })
}

/** A bet or raise that puts the whole stack in, whatever the bot called it. A call for the rest is not one. */
function shoves(engine: HoldemEngine, seat: number, action: PokerAction): boolean {
  const { stack, betThisStreet } = engine.state.players[seat]
  if (action.type === 'all-in') return betThisStreet + stack > engine.state.currentBet
  return (action.type === 'bet' || action.type === 'raise') && (action.amount ?? 0) >= betThisStreet + stack
}

function count(tally: Tally, engine: HoldemEngine, seat: number, action: PokerAction): void {
  tally.decisions++
  if (action.type === 'fold') {
    tally.folds++
    if (equityVsRandom(engine, seat) >= 0.8) tally.strongFolds++
  }
  if (shoves(engine, seat, action)) {
    tally.allIns++
    if (equityVsRandom(engine, seat) <= 0.35) tally.weakAllIns++
  }
}

/** One hand from `stack` chips each. Returns what seat 0 won, in big blinds. */
function playHand(
  seats: [Seat, Seat],
  stack: number,
  seed: number,
  model?: OpponentModel,
  log?: (line: string) => void,
  names = ['NEW', 'old'],
): number {
  const players = seats.map(({ id }) => ({ id, name: id, stack }))
  const engine = new HoldemEngine(players, { smallBlind: BIG_BLIND / 2, bigBlind: BIG_BLIND, ante: 0 }, createRng(seed))
  engine.startHand()
  let street = ''
  let guard = 0
  while (engine.state.handInProgress) {
    if (guard++ > 400) throw new Error('hand never finished')
    const index = engine.state.currentPlayerIndex
    const actor = engine.state.players[index]
    const action = seats[index].agent.decideAction(buildObservation(engine, actor.id))
    const tally = seats[index].tally
    if (tally) count(tally, engine, index, action)
    if (log) {
      if (engine.state.street !== street) {
        street = engine.state.street
        log(`  ${street} ${engine.state.communityCards.map(cardToString).join(' ')}`)
      }
      const facing = (engine.state.currentBet - actor.betThisStreet) / BIG_BLIND
      const pot = engine.state.players.reduce((sum, p) => sum + p.totalContributed, 0) / BIG_BLIND
      const to = action.amount === undefined ? '' : ` to ${action.amount / BIG_BLIND}`
      log(
        `    ${names[index]} ${actor.holeCards.map(cardToString).join('')} (${(equityVsRandom(engine, index) * 100).toFixed(0)}% v random) pot ${pot} facing ${facing}: ${action.type}${to}${shoves(engine, index, action) ? ' ALL-IN' : ''}`,
      )
    }
    model?.observe(action, actionContext(engine.state, actor.id))
    engine.act(action)
  }
  if (model) {
    const showdown = showdownOf(engine.state)
    if (showdown) model.observeShowdown(showdown)
    const results = engine.state.lastResults
    const potSize = results.reduce((sum, r) => sum + r.potAmount, 0)
    engine.state.players.forEach((player, i) => {
      const won = results.reduce(
        (sum, r) => sum + (r.winnerIds.includes(player.id) ? r.potAmount / r.winnerIds.length : 0),
        0,
      )
      seats[i].agent.observeResult?.({ stack: player.stack, shareWon: potSize ? won / potSize : 0, potSize })
    })
  }
  const net = (engine.state.players[0].stack - stack) / BIG_BLIND
  log?.(`  board ${engine.state.communityCards.map(cardToString).join(' ')}; ${names[0]} ${net >= 0 ? '+' : ''}${net} bb`)
  return net
}

function partOf(text: string | undefined): (block: number) => boolean {
  const [part, parts] = (text ?? '0/1').split('/').map(Number)
  if (!(parts >= 1 && part >= 0 && part < parts)) throw new Error(`bad part ${text}`)
  return (block) => block % parts === part
}

function save(outDir: string, block: Block): void {
  mkdirSync(outDir, { recursive: true })
  writeFileSync(`${outDir}/block-${String(block.block).padStart(4, '0')}.json`, JSON.stringify(block))
}

function h2h(args: string[]): void {
  const fileA = readJson<BlueprintFile>(args[0])
  const fileB = readJson<BlueprintFile>(args[1])
  const first = Number(args[2])
  const pairs = Number(args[3])
  const mine = partOf(args[5])
  if (fileA.options.stack !== fileB.options.stack) throw new Error('the two files are for different depths')
  const depth = Number(args[6] ?? fileA.options.stack)
  for (let block = 0; block * BLOCK < pairs; block++) {
    if (!mine(block)) continue
    const bot = (id: string, file: BlueprintFile): Seat => ({
      id,
      agent: new BlueprintBot(file, { fallback: new HeuristicBot(createRng(9 + block)), rng: createRng(9 + block) }),
    })
    const a = bot('a', fileA)
    const b = bot('b', fileB)
    const diffs: number[] = []
    for (let i = block * BLOCK; i < Math.min(pairs, (block + 1) * BLOCK); i++) {
      diffs.push(playHand([b, a], depth * BIG_BLIND, first + i) - playHand([a, b], depth * BIG_BLIND, first + i))
    }
    save(args[4], { mode: 'h2h', block, label: `${depth}bb`, diffs })
  }
}

/** What the app gives every bot: the preflop book first, then the heads-up set. */
function loadSets(dirA: string, newPath: string): { a: Fundamentals; b: Fundamentals; depth: number } {
  const today = DEPTHS.map((depth) => readJson<BlueprintFile>(`${dirA}/blueprint-${depth}.json`))
  const fresh = readJson<BlueprintFile>(newPath)
  const depth = fresh.options.stack
  if (!DEPTHS.includes(depth)) throw new Error(`no shipped file at ${depth}bb`)
  const preflop = readdirSync('src/gto/holdem')
    .filter((name) => /^preflop-\dmax-\d+\.json$/.test(name))
    .map((name) => readJson<MultiwayStrategyFile>(`src/gto/holdem/${name}`))
  const build = (files: BlueprintFile[]) =>
    firstAnswer(new MultiwayPreflopBook(preflop), new BlueprintSetBot(files, { rng: createRng(1) }))
  return { a: build(today), b: build(today.map((file) => (file.options.stack === depth ? fresh : file))), depth }
}

/** Two bots of one randomised character, B with the new set and A with today's, sharing one table's reads. */
function seatTable(sets: ReturnType<typeof loadSets>, first: number, table: number) {
  const archetype = CAST[table % CAST.length]
  const profile = randomizeProfile(archetype, createRng(first + 500_000 + table))
  const model = new OpponentModel()
  const seat = (id: string, fundamentals: Fundamentals, rngSeed: number): Seat => {
    const agent = new PsychBot(profile, sets.depth * BIG_BLIND, createRng(rngSeed), model)
    agent.useFundamentals(fundamentals)
    return { id, agent, tally: emptyTally() }
  }
  const b = seat('b', sets.b, first + 600_000 + table)
  const a = seat('a', sets.a, first + 700_000 + table)
  return { a, b, model, name: archetype.name }
}

function bots(args: string[]): void {
  const sets = loadSets(args[0], args[1])
  const first = Number(args[2])
  const tables = Number(args[3])
  const mine = partOf(args[5])
  for (let table = 0; table < tables; table++) {
    if (!mine(table)) continue
    const { a, b, model, name } = seatTable(sets, first, table)
    const diffs: number[] = []
    for (let i = 0; i < PAIRS_PER_TABLE; i++) {
      const seed = first + table * PAIRS_PER_TABLE + i
      const stack = sets.depth * BIG_BLIND
      diffs.push(playHand([b, a], stack, seed, model) - playHand([a, b], stack, seed, model))
    }
    save(args[4], { mode: 'bots', block: table, label: name, diffs, a: a.tally, b: b.tally })
  }
}

/** B minus A in bb/100 and its standard error, from values that are each an average over pairs. */
function rateOf(values: number[]): { rate: number; se: number } {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)
  return { rate: (mean / 2) * 100, se: (Math.sqrt(variance / values.length) / 2) * 100 }
}

const signed = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`

function sum(args: string[]): void {
  const blocks = readdirSync(args[0])
    .filter((name) => /^block-\d+\.json$/.test(name))
    .sort()
    .map((name) => readJson<Block>(`${args[0]}/${name}`))
  const perTable = blocks[0].mode === 'bots'
  // Hands at one table share tilt and reads, so a table counts as one observation.
  const values = (list: Block[]) =>
    perTable ? list.map((b) => b.diffs.reduce((s, d) => s + d, 0) / b.diffs.length) : list.flatMap((b) => b.diffs)
  const { rate, se } = rateOf(values(blocks))
  const pairs = blocks.reduce((n, b) => n + b.diffs.length, 0)
  console.log(`${args[0]}: ${pairs} pairs in ${blocks.length} blocks`)
  console.log(`  B minus A ${signed(rate)} +/- ${se.toFixed(2)} bb/100, one-sided 95% lower bound ${signed(rate - Z_ONE_SIDED_05 * se)}, mean/se ${(rate / se).toFixed(2)}`)
  if (!perTable) return
  for (const label of new Set(blocks.map((b) => b.label))) {
    const part = rateOf(values(blocks.filter((b) => b.label === label)))
    console.log(`  ${label.padEnd(24)} ${signed(part.rate)} +/- ${part.se.toFixed(2)}`)
  }
  for (const side of ['a', 'b'] as const) {
    const total = emptyTally()
    for (const block of blocks) {
      for (const key of Object.keys(total) as (keyof Tally)[]) total[key] += block[side]?.[key] ?? 0
    }
    console.log(`  ${side === 'a' ? 'today' : 'new  '} ${JSON.stringify(total)}`)
  }
}

function hands(args: string[]): void {
  const sets = loadSets(args[0], args[1])
  const first = Number(args[2])
  for (let i = 0; i < Number(args[3]); i++) {
    // The same deal with the new set on the button, then in the big blind.
    for (const newOnButton of [true, false]) {
      const { a, b, model, name } = seatTable(sets, first, i)
      console.log(`#${i + 1} ${name}, ${sets.depth}bb, new set ${newOnButton ? 'on the button' : 'in the big blind'}`)
      const names = newOnButton ? ['NEW', 'old'] : ['old', 'NEW']
      const print = (line: string) => console.log(line)
      playHand(newOnButton ? [b, a] : [a, b], sets.depth * BIG_BLIND, first + i, model, print, names)
    }
  }
}

export default function main(args: string[]): void {
  const [command, ...rest] = args
  const commands: Record<string, (args: string[]) => void> = { h2h, bots, sum, hands }
  if (!commands[command]) throw new Error('usage: heads-up-compare.ts h2h | bots | sum | hands ...')
  commands[command](rest)
}

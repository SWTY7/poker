import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import type { Agent } from '../src/ai/agent'
import { buildObservation } from '../src/ai/observation'
import { OpponentModel, actionContext, showdownOf } from '../src/ai/psychology/opponent-model'
import { CAST, PRO, randomizeProfile, type PsychProfile } from '../src/ai/psychology/profile'
import { PsychBot, firstAnswer, type Fundamentals } from '../src/ai/psychology/psych-bot'
import { profileAtStrength } from '../src/game/table-strength'
import { planEvent } from '../src/game/tour'
import { BlueprintSetBot } from '../src/gto/holdem/blueprint-set'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import type { MultiwayStrategyFile } from '../src/gto/holdem/preflop-multiway'
import { MultiwayPreflopBook } from '../src/gto/holdem/preflop-multiway-bot'
import { TableBlueprint, type TableFile } from '../src/gto/holdem/table-blueprint'
import { Deck } from '../src/poker/deck'
import { HoldemEngine } from '../src/poker/game-engine'
import type { GameState } from '../src/poker/game-state'
import { createRng, shuffle, type Rng } from '../src/utils/random'
import { baselineEvent as frozenEvent } from './baseline-bot/cities'
import { BlueprintSetBot as FrozenBlueprintSetBot } from './baseline-bot/holdem/blueprint-set'
import { MultiwayPreflopBook as FrozenPreflopBook } from './baseline-bot/holdem/preflop-multiway-bot'
import { OpponentModel as FrozenOpponentModel } from './baseline-bot/psychology/opponent-model'
import { CAST as FROZEN_CAST, PRO as FROZEN_PRO, randomizeProfile as frozenRandomize } from './baseline-bot/psychology/profile'
import { PsychBot as FrozenPsychBot, firstAnswer as frozenFirstAnswer } from './baseline-bot/psychology/psych-bot'
import { AbcPlayer, AlwaysCall, AlwaysRaise, SolvedPlayer, TagPlayer } from './table-bots'

/**
 * How strong the bots are at a full table.
 *
 *   npm run benchmark:table -- --hero=abc --field=new:sydney --sessions=40
 *   npm run benchmark:table -- --hero=new:sydney --field=old:sydney --heroes=3 --deals=final
 *
 * hero / field   abc, tag, call, raise (scripts), or new:X / old:X, where X is
 *                cast, easy (the cast at an easy table), pro or a World
 *                Tour city, `new` is the code in src/ and
 *                `old` the frozen copy in scripts/baseline-bot. Or solved:X, the
 *                solved strategies alone with no character: X is table (the
 *                table blueprint), book (preflop solves, then the table) or
 *                today (preflop solves, then the heads-up blueprints), or
 *                shipped (the table blueprint in src/, whatever --table says).
 *                new:X@.8,0,2,.5 gives everyone that discipline, habits and
 *                level instead of their own, and that share of their tilt,
 *                to try a setting
 * table          another table blueprint file, to try one before shipping it
 * old            a folder holding another copy of the repo's src/, to be `old` instead
 *                of the frozen bots: git worktree add --detach bench-main origin/main
 * heroes         seats the hero side holds, 1 or 3 (default 1)
 * deals          tuning (default), final, final2, final3 or final4: sets of deals that never overlap
 * stack          big blinds everyone starts each hand with (default 100)
 *
 * Six-handed, topped up before every hand. A session is 12
 * deals played six times with the players moved round one seat each time, so
 * each player holds every seat's cards: most of the luck of the deal cancels.
 * The standard error is taken over whole sessions. Each session is written to
 * bench-results/ as it ends, and a repeated command carries on from there.
 * It can't tell that the bots' code has changed: give new code a new --label.
 */

/** The code behind `old`: the frozen bots, or another copy of src/ (--old). */
let OldBlueprintSetBot = FrozenBlueprintSetBot
let OldPreflopBook = FrozenPreflopBook
let OldOpponentModel = FrozenOpponentModel
let OldPsychBot = FrozenPsychBot
let OLD_CAST = FROZEN_CAST
let OLD_PRO = FROZEN_PRO
let oldRandomize = frozenRandomize
let oldFirstAnswer = frozenFirstAnswer
let baselineEvent = frozenEvent

async function switchOld(folder: string): Promise<void> {
  const load = (file: string) => import(/* @vite-ignore */ `/${folder}/src/${file}.ts`)
  OldBlueprintSetBot = (await load('gto/holdem/blueprint-set')).BlueprintSetBot
  OldPreflopBook = (await load('gto/holdem/preflop-multiway-bot')).MultiwayPreflopBook
  OldOpponentModel = (await load('ai/psychology/opponent-model')).OpponentModel
  ;({ PsychBot: OldPsychBot, firstAnswer: oldFirstAnswer } = await load('ai/psychology/psych-bot'))
  ;({ CAST: OLD_CAST, PRO: OLD_PRO, randomizeProfile: oldRandomize } = await load('ai/psychology/profile'))
  const tour = (await load('game/tour')) as { planEvent: typeof planEvent }
  baselineEvent = (city, rng) => tour.planEvent(city, rng).map((seat) => seat.profile) as never
}

const SEATS = 6
const DEALS = 12
const BIG_BLIND = 20
const STACK = 100 * BIG_BLIND
/** The stacks everyone starts each hand with, in chips. */
let stackSize = STACK
const RESULTS = 'bench-results'
const FIRST_SEED = { tuning: 10_000_000, final: 900_000_000, final2: 1_900_000_000, final3: 2_900_000_000, final4: 3_900_000_000 }

/** Counts for one side of the table, summed over its seats. */
const STATS = ['hands', 'vpip', 'pfr', 'threeBet', 'threeBetChance', 'faced', 'folded', 'sawFlop', 'showdown', 'decisions', 'ms', 'maxMs', 'over150'] as const
type Stats = Record<(typeof STATS)[number], number>
const noStats = (): Stats => Object.fromEntries(STATS.map((k) => [k, 0])) as Stats
const addStats = (to: Stats, from: Stats) => {
  for (const k of STATS) to[k] = k === 'maxMs' ? Math.max(to[k], from[k]) : to[k] + from[k]
}

interface SessionResult {
  session: number
  /** Big blinds the hero side won, over `heroHands` seat-hands. */
  net: number
  heroHands: number
  hero: Stats
  field: Stats
}

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf-8')) as T

interface Solved {
  now: Fundamentals
  old: Fundamentals
  alone: Record<string, Fundamentals>
}

function loadFundamentals(tablePath?: string): Solved {
  const dir = 'src/gto/holdem'
  const blueprints = [10, 20, 40, 75].map((d) => readJson<BlueprintFile>(`${dir}/blueprint-${d}.json`))
  const preflop = readdirSync(dir)
    .filter((name) => /^preflop-\dmax-\d+\.json$/.test(name))
    .map((name) => readJson<MultiwayStrategyFile>(`${dir}/${name}`))
  const old = () => oldFirstAnswer(new OldPreflopBook(preflop), new OldBlueprintSetBot(blueprints, { rng: createRng(1) }))
  const table = new TableBlueprint(readJson<TableFile>(tablePath ?? `${dir}/table.json`))
  const book = new MultiwayPreflopBook(preflop, { table })
  return {
    now: firstAnswer(book, new BlueprintSetBot(blueprints, { rng: createRng(1) })),
    old: old(),
    alone: { table, shipped: new TableBlueprint(readJson<TableFile>(`${dir}/table.json`)), book: new MultiwayPreflopBook(preflop, { table, treesFirst: true }), today: old() },
  }
}

/** Everything one table shares: the reads both generations of bots keep on the players. */
interface Table {
  now: OpponentModel
  old: FrozenOpponentModel
}

type Maker = (table: Table, seed: number) => Agent

/** `count` players of a kind. The same seed gives old and new the same characters. */
function makers(kind: string, count: number, rng: Rng, solved: Solved): Maker[] {
  const scripts: Record<string, () => Agent> = {
    abc: () => new AbcPlayer(),
    tag: () => new TagPlayer(),
    call: () => new AlwaysCall(),
    raise: () => new AlwaysRaise(),
  }
  if (scripts[kind]) return Array.from({ length: count }, () => () => scripts[kind]())
  const [generation, seating] = kind.split(':')
  const [table, dials] = seating?.split('@') ?? []
  if (generation === 'solved') {
    if (!solved.alone[table]) throw new Error(`Unknown player ${kind}`)
    return Array.from({ length: count }, () => (_: Table, seed: number) => new SolvedPlayer(solved.alone[table], createRng(seed)))
  }
  if (!table || !['new', 'old'].includes(generation)) throw new Error(`Unknown player ${kind}`)
  const old = generation === 'old'
  let profiles: PsychProfile[]
  if (table === 'pro') {
    profiles = Array.from({ length: SEATS }, () => (old ? oldRandomize(OLD_PRO, rng) : randomizeProfile(PRO, rng)))
  } else if (table === 'cast') {
    profiles = (old ? OLD_CAST : CAST).map((p) => (old ? oldRandomize(p, rng) : randomizeProfile(p, rng)))
    shuffle(profiles, rng)
  } else if (table === 'easy') {
    if (old) throw new Error('The old bots are frozen')
    profiles = CAST.map((p) => profileAtStrength(randomizeProfile(p, rng), 'easy'))
    shuffle(profiles, rng)
  } else {
    profiles = old ? baselineEvent(table, rng) : planEvent(table, rng).map((seat) => seat.profile)
  }
  if (dials) {
    if (old) throw new Error('The old bots are frozen')
    const [discipline, habits, level, tilt = 1] = dials.split(',').map(Number)
    profiles = profiles.map((p) => ({ ...p, discipline, habits, level, tilt: { ...p.tilt, kappa: p.tilt.kappa * tilt } }))
  }
  return Array.from({ length: count }, (_, i) => (reads: Table, seed: number) => {
    const profile = profiles[i % profiles.length]
    const bot = old
      ? new OldPsychBot(profile, stackSize, createRng(seed), reads.old)
      : new PsychBot(profile, stackSize, createRng(seed), reads.now)
    bot.useFundamentals(old ? solved.old : solved.now)
    return bot
  })
}

const AGGRESSIVE = new Set(['bet', 'raise', 'all-in'])

function countHand(state: GameState, id: string, into: Stats): void {
  into.hands++
  let raises = 0
  let vpip = false
  let pfr = false
  let chance = false
  let threeBet = false
  for (const action of state.actionHistory) {
    if (action.street !== 'preflop') break
    const aggressive = AGGRESSIVE.has(action.type)
    if (action.playerId === id) {
      vpip ||= aggressive || action.type === 'call'
      pfr ||= aggressive
      if (raises === 1) {
        chance = true
        threeBet ||= aggressive
      }
    }
    if (aggressive) raises++
  }
  into.vpip += +vpip
  into.pfr += +pfr
  into.threeBetChance += +chance
  into.threeBet += +threeBet
  const folded = state.players.find((p) => p.id === id)!.folded
  const foldedPreflop = state.actionHistory.some((a) => a.playerId === id && a.type === 'fold' && a.street === 'preflop')
  if (state.communityCards.length >= 3 && !foldedPreflop) into.sawFlop++
  if (state.street === 'showdown' && !folded) into.showdown++
}

export function playSession(session: number, firstSeed: number, heroKind: string, fieldKind: string, heroes: number, solved: Solved): SessionResult {
  const seed = firstSeed + session * 1000
  const heroMakers = makers(heroKind, heroes, createRng(seed), solved)
  const fieldMakers = makers(fieldKind, SEATS - heroes, createRng(seed), solved)
  // Three heroes sit in every other seat, one hero sits anywhere: the rotation evens it out.
  const isHero = Array.from({ length: SEATS }, (_, i) => (heroes === 1 ? i === 0 : i % 2 === 0))
  const lineup = isHero.map((hero) => (hero ? heroMakers.shift()! : fieldMakers.shift()!))
  const result: SessionResult = { session, net: 0, heroHands: 0, hero: noStats(), field: noStats() }

  for (let rotation = 0; rotation < SEATS; rotation++) {
    const table: Table = { now: new OpponentModel(), old: new OldOpponentModel() }
    const playerAt = (seat: number) => (seat + rotation) % SEATS
    const players = Array.from({ length: SEATS }, (_, seat) => ({ id: `p${playerAt(seat)}`, name: `P${playerAt(seat)}`, stack: stackSize }))
    const agents = new Map(lineup.map((make, i) => [`p${i}`, make(table, seed + rotation * 10 + i)]))
    const sideOf = (id: string) => (isHero[Number(id.slice(1))] ? result.hero : result.field)
    const engine = new HoldemEngine(players, { smallBlind: BIG_BLIND / 2, bigBlind: BIG_BLIND, ante: 0 }, createRng(seed))

    for (let deal = 0; deal < DEALS; deal++) {
      for (const p of engine.state.players) {
        p.stack = stackSize
        p.isEliminated = false
      }
      engine.state.eliminationOrder = []
      engine.startHand(new Deck(createRng(seed * 13 + deal)))
      for (let guard = 0; engine.state.handInProgress; guard++) {
        if (guard > 500) throw new Error('hand never finished')
        const id = engine.state.players[engine.state.currentPlayerIndex].id
        const observation = buildObservation(engine, id)
        const start = performance.now()
        const action = agents.get(id)!.decideAction(observation)
        const ms = performance.now() - start
        const context = actionContext(engine.state, id)
        const side = sideOf(id)
        side.decisions++
        side.ms += ms
        side.maxMs = Math.max(side.maxMs, ms)
        side.over150 += +(ms > 150)
        if (context.postflop && context.facingBet) {
          side.faced++
          side.folded += +(action.type === 'fold')
        }
        table.now.observe(action, context)
        table.old.observe(action, context)
        engine.act(action)
      }
      const state = engine.state
      const pot = state.players.reduce((sum, p) => sum + p.totalContributed, 0)
      for (const p of state.players) {
        const won = state.lastResults.reduce((sum, r) => sum + (r.winnerIds.includes(p.id) ? r.potAmount / r.winnerIds.length : 0), 0)
        agents.get(p.id)!.observeResult?.({ stack: p.stack, shareWon: won / pot, potSize: pot })
        countHand(state, p.id, sideOf(p.id))
        if (isHero[Number(p.id.slice(1))]) {
          result.net += (p.stack - stackSize) / BIG_BLIND
          result.heroHands++
        }
      }
      const showdown = showdownOf(state)
      if (showdown) {
        table.now.observeShowdown(showdown)
        table.old.observeShowdown(showdown)
      }
    }
  }
  return result
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

export function summarise(results: SessionResult[]) {
  const perSession = results.map((r) => (100 * r.net) / r.heroHands)
  const bb100 = mean(perSession)
  const variance = perSession.reduce((sum, x) => sum + (x - bb100) ** 2, 0) / Math.max(perSession.length - 1, 1)
  const side = (which: 'hero' | 'field') => {
    const total = noStats()
    for (const r of results) addStats(total, r[which])
    return total
  }
  return { hands: results.reduce((n, r) => n + r.heroHands, 0), bb100, se: Math.sqrt(variance / perSession.length), hero: side('hero'), field: side('field') }
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}%` : '-').padStart(5)
const describe = (s: Stats) =>
  `VPIP${pct(s.vpip, s.hands)}  PFR${pct(s.pfr, s.hands)}  3-bet${pct(s.threeBet, s.threeBetChance)}  fold to bet${pct(s.folded, s.faced)}` +
  `  showdown${pct(s.showdown, s.sawFlop)}  ${(s.ms / s.decisions).toFixed(1)} ms (max ${s.maxMs.toFixed(0)}, over 150: ${s.over150}/${s.decisions})`

export default async function main(args: string[]): Promise<void> {
  const options = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=') as [string, string]))
  const { hero = 'abc', field = 'new:cast', deals = 'tuning', label = '' } = options
  const heroes = Number(options.heroes ?? 1)
  const sessions = Number(options.sessions ?? 40)
  const jobs = Number(options.jobs ?? 2)
  if (options.old) await switchOld(options.old)
  if (options.stack) stackSize = Number(options.stack) * BIG_BLIND
  const firstSeed = FIRST_SEED[deals as keyof typeof FIRST_SEED]
  if (!firstSeed) throw new Error(`--deals is ${Object.keys(FIRST_SEED).join(', ')}`)

  mkdirSync(RESULTS, { recursive: true })
  const file = `${RESULTS}/${[label, hero, 'vs', field, `x${heroes}`, options.stack && `${options.stack}bb`, options.table && basename(options.table, '.json'), options.old, deals].filter(Boolean).join('-').replaceAll(':', '_')}.jsonl`
  // By session, so that one played twice (a run restarted too early) counts once.
  const done = (): SessionResult[] => {
    const lines = existsSync(file) ? readFileSync(file, 'utf-8').split('\n').filter(Boolean) : []
    return [...new Map(lines.map((line) => JSON.parse(line) as SessionResult).map((r) => [r.session, r])).values()]
  }
  const finished = new Set(done().map((r) => r.session))
  const wanted = Array.from({ length: sessions }, (_, i) => i).filter((s) => !finished.has(s))

  if (options.job !== undefined || jobs === 1) {
    const solved = loadFundamentals(options.table)
    for (const session of wanted) {
      if (session % jobs !== Number(options.job ?? 0)) continue
      appendFileSync(file, `${JSON.stringify(playSession(session, firstSeed, hero, field, heroes, solved))}\n`)
    }
    if (options.job !== undefined) return
  } else if (wanted.length > 0) {
    await Promise.all(
      Array.from({ length: jobs }, (_, job) => new Promise<void>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run.mjs', 'scripts/benchmark-table.ts', ...args, `--jobs=${jobs}`, `--job=${job}`], { stdio: ['ignore', 'inherit', 'inherit'] })
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`job ${job} failed`))))
      })),
    )
  }
  const r = summarise(done().filter((x) => x.session < sessions))
  console.log(`${label ? `[${label}] ` : ''}${hero} x${heroes} against ${field}, ${deals} deals${options.stack ? `, ${options.stack} bb` : ''}`)
  console.log(`  ${r.bb100 >= 0 ? '+' : ''}${r.bb100.toFixed(1)} +/- ${r.se.toFixed(1)} bb/100 over ${r.hands} hands (one standard error)`)
  console.log(`  hero   ${describe(r.hero)}`)
  console.log(`  field  ${describe(r.field)}`)
}

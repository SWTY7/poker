import { spawn } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { buildObservation } from '../src/ai/observation'
import { OpponentModel, actionContext, showdownOf } from '../src/ai/psychology/opponent-model'
import { CAST, randomizeProfile, type PsychProfile } from '../src/ai/psychology/profile'
import { PsychBot, firstAnswer, type Fundamentals } from '../src/ai/psychology/psych-bot'
import { sizeActions, blindsFrom } from '../src/ai/psychology/sizing'
import { risingBlinds } from '../src/game/blinds'
import { profileAtStrength } from '../src/game/table-strength'
import { cityById, planEvent, structureFor } from '../src/game/tour'
import { blindLevel, levelForHandsCompleted } from '../src/game/tournament'
import { BlueprintSetBot } from '../src/gto/holdem/blueprint-set'
import type { BlueprintFile } from '../src/gto/holdem/blueprint'
import type { MultiwayStrategyFile } from '../src/gto/holdem/preflop-multiway'
import { MultiwayPreflopBook } from '../src/gto/holdem/preflop-multiway-bot'
import { HoldemEngine } from '../src/poker/game-engine'
import { createRng, shuffle } from '../src/utils/random'

/**
 * How big the bots bet, in games as they are really played: six bots, rising
 * blinds, until one has all the chips (or 60 hands).
 *
 *   npm run bet-sizes -- --games=24 --seed=1
 *
 * Two tables at a time (--jobs), to leave the computer usable.
 *
 * For quick play, an easy quick play table, a cash game (blinds that stay,
 * everyone topped up) and three cities. Opens are in big blinds; bets and
 * raises after the flop are a share of the pot once the call is in (sizing.ts).
 * All-ins are counted apart, since a stack sets their size rather than a choice.
 */

const TABLES = ['quick', 'easy', 'cash', 'lisbon', 'macau', 'sydney'] as const
type TableName = (typeof TABLES)[number]
const MAX_HANDS = 60

interface Counts {
  hands: number
  /** First raises with nobody in yet, in big blinds. */
  opens: number[]
  /** Raises of a raise, as a multiple of the bet they raise. */
  reraises: number[]
  /** First bets on the flop, turn and river, as a share of the pot. */
  bets: number[]
  /** Raises after the flop, same measure. */
  raises: number[]
  shoves: { preflop: number; postflop: number }
  /** Times a player could bet first after the flop, and did. */
  chances: number
}
const none = (): Counts => ({ hands: 0, opens: [], reraises: [], bets: [], raises: [], shoves: { preflop: 0, postflop: 0 }, chances: 0 })

function loadFundamentals(): Fundamentals {
  const dir = 'src/gto/holdem'
  const read = <T>(name: string): T => JSON.parse(readFileSync(`${dir}/${name}`, 'utf-8')) as T
  const books = readdirSync(dir).filter((name) => /^preflop-\dmax-\d+\.json$/.test(name))
  return firstAnswer(
    new MultiwayPreflopBook(books.map((name) => read<MultiwayStrategyFile>(name))),
    new BlueprintSetBot([10, 20, 40, 75].map((d) => read<BlueprintFile>(`blueprint-${d}.json`)), { rng: createRng(1) }),
  )
}

function playGame(table: TableName, seed: number, solved: Fundamentals, into: Counts): void {
  const rng = createRng(seed)
  const city = cityById(table)
  const structure = city && structureFor(city)
  const stack = structure ? structure.startingStack : 1_000
  const opening = structure ? blindLevel(structure, 1) : { smallBlind: table === 'cash' ? 5 : 10, bigBlind: table === 'cash' ? 10 : 20, ante: 0 }
  let profiles: PsychProfile[]
  if (city) profiles = [...planEvent(city.id, rng), ...planEvent(city.id, rng)].slice(0, 6).map((s) => s.profile)
  else {
    const cast = [...CAST]
    shuffle(cast, rng)
    profiles = Array.from({ length: 6 }, (_, i) => profileAtStrength(randomizeProfile(cast[i % cast.length], rng), table === 'easy' ? 'easy' : 'hard'))
  }
  const reads = new OpponentModel()
  const agents = new Map(
    profiles.map((profile, i) => {
      const bot = new PsychBot(profile, stack, createRng(seed * 7 + i), reads)
      bot.useFundamentals(solved)
      return [`p${i}`, bot] as const
    }),
  )
  const engine = new HoldemEngine(profiles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, stack })), opening, createRng(seed * 13))

  for (let hand = 0; hand < MAX_HANDS; hand++) {
    if (table === 'cash') {
      for (const p of engine.state.players) Object.assign(p, { stack, isEliminated: false })
      engine.state.eliminationOrder = []
    } else {
      if (engine.state.players.filter((p) => p.stack > 0).length < 2) return
      const level = levelForHandsCompleted({ handsPerLevel: structure?.handsPerLevel ?? 6 }, hand)
      const { smallBlind, bigBlind, ante } = structure ? blindLevel(structure, level) : risingBlinds(opening, level)
      engine.setBlinds({ smallBlind, bigBlind, ante })
    }
    engine.startHand()
    into.hands++
    while (engine.state.handInProgress) {
      const state = engine.state
      const player = state.players[state.currentPlayerIndex]
      const observation = buildObservation(engine, player.id)
      const action = agents.get(player.id)!.decideAction(observation)
      const postflop = state.street !== 'preflop'
      if (postflop && state.currentBet === 0) into.chances++
      const to = action.type === 'all-in' ? player.betThisStreet + player.stack : (action.amount ?? 0)
      if (['bet', 'raise', 'all-in'].includes(action.type) && to > state.currentBet) {
        const bigBlind = state.config.bigBlind
        const sized = sizeActions(
          [...state.actionHistory, { ...action, amount: to, street: state.street }],
          blindsFrom(observation.players, bigBlind),
          bigBlind,
          state.street,
        ).at(-1)!
        const raisedBefore = state.actionHistory.some((a) => a.street === 'preflop' && ['raise', 'bet', 'all-in'].includes(a.type))
        const limped = state.actionHistory.some((a) => a.street === 'preflop' && a.type === 'call')
        if (to >= player.betThisStreet + player.stack) into.shoves[postflop ? 'postflop' : 'preflop']++
        else if (postflop) (state.currentBet > 0 ? into.raises : into.bets).push(sized.fraction!)
        else if (raisedBefore) into.reraises.push(to / state.currentBet)
        else if (!limped) into.opens.push(to / bigBlind)
      }
      reads.observe(action, actionContext(state, player.id))
      engine.act(action)
    }
    const { state } = engine
    const pot = state.players.reduce((sum, p) => sum + p.totalContributed, 0)
    for (const p of state.players) {
      const won = state.lastResults.reduce((sum, r) => sum + (r.winnerIds.includes(p.id) ? r.potAmount / r.winnerIds.length : 0), 0)
      if (pot > 0) agents.get(p.id)!.observeResult?.({ stack: p.stack, shareWon: won / pot, potSize: pot })
    }
    const showdown = showdownOf(state)
    if (showdown) reads.observeShowdown(showdown)
  }
}

const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))] ?? NaN
const share = (xs: number[], from: number, to: number) => `${Math.round((100 * xs.filter((x) => x >= from && x < to).length) / Math.max(xs.length, 1))}%`.padStart(4)
const middle = (xs: number[]) => `median ${quantile(xs, 0.5).toFixed(2)} (middle half ${quantile(xs, 0.25).toFixed(2)} to ${quantile(xs, 0.75).toFixed(2)}, n ${xs.length})`

function report(table: string, c: Counts): void {
  console.log(`\n${table}: ${c.hands} hands`)
  console.log(`  open, big blinds   ${middle(c.opens)}`)
  console.log(`  re-raise, times    ${middle(c.reraises)}`)
  console.log(`  bet, share of pot  ${middle(c.bets)}; bets ${Math.round((100 * c.bets.length) / Math.max(c.chances, 1))}% of chances`)
  console.log(`    up to 0.4 ${share(c.bets, 0, 0.42)}   half ${share(c.bets, 0.42, 0.625)}   three quarters ${share(c.bets, 0.625, 0.875)}   pot ${share(c.bets, 0.875, 1.25)}   more ${share(c.bets, 1.25, Infinity)}`)
  console.log(`  raise, share       ${middle(c.raises)}`)
  console.log(`  all in             ${c.shoves.preflop} before the flop, ${c.shoves.postflop} after`)
}

export default async function main(args: string[]): Promise<void> {
  const options = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=') as [string, string]))
  const games = Number(options.games ?? 24)
  const first = Number(options.seed ?? 1) * 100_000
  if (options.table) {
    const solved = loadFundamentals()
    const counts = none()
    for (let game = 0; game < games; game++) playGame(options.table as TableName, first + game, solved, counts)
    console.log(JSON.stringify(counts))
    return
  }
  const outputs: string[] = []
  const waiting = [...TABLES.entries()]
  const play = (table: TableName) =>
    new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/run.mjs', 'scripts/bet-sizes.ts', ...args, `--table=${table}`], { stdio: ['ignore', 'pipe', 'inherit'] })
      let out = ''
      child.stdout.on('data', (chunk) => (out += chunk))
      child.on('exit', (code) => (code === 0 ? resolve(out) : reject(new Error(`${table} failed`))))
    })
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) outputs[next[0]] = await play(next[1])
  }
  await Promise.all(Array.from({ length: Number(options.jobs ?? 2) }, worker))
  TABLES.forEach((table, i) => report(table, JSON.parse(outputs[i].trim().split('\n').at(-1)!) as Counts))
}

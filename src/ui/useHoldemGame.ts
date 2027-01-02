import { useCallback, useEffect, useRef, useState } from 'react'
import { HoldemEngine } from '../poker/game-engine'
import type { PlayerSetup } from '../poker/game-engine'
import type { ActionType, GameState, PokerAction, Street } from '../poker/game-state'
import { buildObservation } from '../ai/observation'
import type { Agent, WeightedAction } from '../ai/agent'
import { PsychBot, firstAnswer, type Fundamentals } from '../ai/psychology/psych-bot'
import { OpponentModel, actionContext, showdownOf } from '../ai/psychology/opponent-model'
import { CAST, PRO, randomizeProfile } from '../ai/psychology/profile'
import { risingBlinds } from '../game/blinds'
import { profileAtStrength, type TableStrength } from '../game/table-strength'
import { blindLevel, levelForHandsCompleted, type TournamentStructure } from '../game/tournament'
import type { RivalSession } from '../game/rivals'
import type { SavedTable } from '../game/saved-game'
import { createRng, shuffle } from '../utils/random'
import { readEnum, writeString } from '../utils/storage'
import { HandLogger, appendHand, mixByKind, type HandRecord } from '../review/log'
import { describeMix, describeMove } from '../review/hand-review'
import { describeRead } from '../review/table-read'
import { keepTrying, type Load } from './keep-trying'

const BOT_NAMES = ['Chip', 'Chris', 'Darla', 'Holly', 'Scarlet', 'Sparky', 'Connie', 'Lars', 'Nova']

export type Speed = 'slow' | 'normal' | 'fast'

/** Wall-clock multiplier applied to every scripted pause. */
const SPEED_FACTOR: Record<Speed, number> = { slow: 1.7, normal: 1, fast: 0.4 }


/** The pause before an opponent acts. The same for every action, so how long it took says nothing about what they did. */
const ACTION_PAUSE = 500

/** Beat held after cards hit the board, before anyone may act on them. */
const DEAL_PAUSE = 950
/** Gap before the next hand when auto-deal is on. */
const NEXT_HAND_PAUSE = 2400

export interface GameConfigOptions {
  playerCount: number
  /**
   * How many of the seats (starting from seat 0) are human-controlled, on
   * this one shared device. 1 is the normal solo game. >1 is local
   * pass-and-play: everyone takes turns handing the device to whoever is up.
   */
  humanCount: number
  startingStack: number
  smallBlind: number
  bigBlind: number
  ante: number
  /** Shows the hero the exact probability of ending up with each hand category, computed purely from their own cards and the board — a study aid, not something a real player would see. */
  showHandOdds: boolean
  /**
   * Present for a tournament: blinds escalate on the structure's own
   * schedule instead of staying fixed at `smallBlind`/`bigBlind`/`ante`
   * above, which still supply the opening level.
   */
  tournament?: { structure: TournamentStructure }
  /** Quick play: the blinds go up after this many hands (game/blinds.ts). 0 or absent, they stay as they are. */
  handsPerLevel?: number
  /** Quick play and cash: how well the bots play (game/table-strength.ts). Absent, as well as they can. */
  strength?: TableStrength
  /**
   * Career: who sits in the bot seats and what they remember of you
   * (game/rivals.ts). Absent, every bot seat is a fresh random character.
   */
  rivals?: RivalSession
  /**
   * Study aid, solo only: after each hand, go back over your decisions in it
   * against the solve, your equity and a professional's play (review/hand-review.ts).
   */
  handReview?: boolean
  /** Study aid, solo only: on your turn, show the solve's mix and what a professional would do. */
  hints?: boolean
}

/** The settings of a saved table. Its rivals are saved apart (`SavedTable.rivals`). */
export type SavedConfig = Omit<GameConfigOptions, 'rivals'>

/** What the table can tell you about the decision in front of you, from the hint line. */
export interface Hint {
  /** The solve's mix in words, where a solve covers the spot. */
  book: string | null
  /** What the `PRO` character would do, in words. */
  pro: string
}

/** The solve's mix and a professional's choice for one spot, asked once and shared by the hint and the log. */
interface Advice {
  key: string
  book: WeightedAction[] | null
  pro: PokerAction | null
}

export interface SessionStats {
  handsPlayed: number
  /** Net profit/loss per human seat, keyed by player id. */
  netByPlayer: Record<string, number>
  /** Largest pot won by anyone, any hand, this session — a lifetime-stat feed, not shown at the table. */
  biggestPot: number
}

/**
 * Builds the table once: the engine, the human seat ids, and one bot per
 * remaining seat.
 *
 * Every bot is the same model — PsychBot, with the solved strategy handed to
 * it once it downloads (see the effect below) — and what makes a table a mix
 * of opponents is the character each seat draws: how much they hate losing,
 * how easily they tilt, how deep they read, and how much they've studied.
 * A professional plays close to the solve and leaves it only when a read on
 * you pays for it; a recreational player mostly plays how the hand feels.
 * Which archetype sits where, and how that archetype plays it, is drawn
 * fresh every table, so a table you've played before is not a table you've
 * already solved.
 *
 * The simpler bots that used to share these seats (a pot-odds calculator,
 * and the same calculator with fixed personality dials) are gone from the
 * table: every one of them was a strict subset of what a PsychBot with the
 * right profile already plays like. RandomBot never sat here — hands against
 * it stop being readable.
 */
function buildTable(options: GameConfigOptions, saved?: SavedTable<SavedConfig>): {
  engine: HoldemEngine
  agents: Record<string, Agent>
  humanIds: string[]
  opponentModel: OpponentModel
  /** Every bot seat — each one takes the solved strategy once it lands. */
  bots: PsychBot[]
  botSeats: { id: string; bot: PsychBot }[]
} {
  const humanCount = Math.min(Math.max(options.humanCount, 1), options.playerCount)

  const cast = options.rivals?.seats
  const players: PlayerSetup[] = Array.from({ length: options.playerCount }, (_, i) => {
    const isHuman = i < humanCount
    const botName = cast?.[i - humanCount]?.name ?? BOT_NAMES[(i - humanCount) % BOT_NAMES.length]
    return {
      id: `p${i}`,
      name: isHuman ? (humanCount === 1 ? 'You' : `Player ${i + 1}`) : botName,
      stack: options.startingStack,
    }
  })

  const engine = saved
    ? HoldemEngine.resume(saved.engine)
    : new HoldemEngine(players, {
        smallBlind: options.smallBlind,
        bigBlind: options.bigBlind,
        ante: options.ante,
      })

  const humanIds = players.slice(0, humanCount).map((p) => p.id)
  const agents: Record<string, Agent> = {}
  const opponentModel = saved ? OpponentModel.fromJSON(saved.reads) : new OpponentModel()
  const tableRng = createRng()
  const archetypes = [...CAST]
  shuffle(archetypes, tableRng)
  const bots: PsychBot[] = []
  const botSeats: { id: string; bot: PsychBot }[] = []

  players.slice(humanCount).forEach((p, i) => {
    const bot = new PsychBot(
      saved?.bots[i].profile ??
        cast?.[i]?.profile ??
        profileAtStrength(randomizeProfile(archetypes[i % archetypes.length], tableRng), options.strength ?? 'hard'),
      options.startingStack,
      createRng(),
      opponentModel,
    )
    if (saved) bot.remember(saved.bots[i].memory)
    agents[p.id] = bot
    bots.push(bot)
    botSeats.push({ id: p.id, bot })
  })

  options.rivals?.seated({ opponentModel, humanIds, botSeats })

  return { engine, agents, humanIds, opponentModel, bots, botSeats }
}

/**
 * `saved` reopens a table exactly as it was left; `onSave` is handed the table
 * after every move, so closing the app costs nothing.
 */
export function useHoldemGame(
  options: GameConfigOptions,
  saved?: SavedTable<SavedConfig>,
  onSave?: (table: SavedTable<SavedConfig>) => void,
) {
  const hasStartedRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /**
   * Collapses every scripted pause while set. 'hand' runs to the end of the
   * hand; 'turn' stops as soon as the action reaches the player holding the
   * device. Both are the same mechanism — the only difference is when they
   * switch themselves off.
   */
  const turboRef = useRef<false | 'hand' | 'turn'>(false)

  const [{ engine, agents, humanIds, opponentModel, bots, botSeats }] = useState(() => buildTable(options, saved))
  /** Solo play never gates — there's only ever one person holding the device. */
  const soloHumanId = humanIds.length === 1 ? humanIds[0] : null
  /**
   * The human's own hand history (review/log.ts), solo only — in
   * pass-and-play one log would mix several people. `solvedRef` holds the
   * table's solve once it loads, so each of the human's decisions is logged
   * next to what the solve does in that spot.
   */
  const [logger] = useState(() =>
    !soloHumanId ? null : saved?.logger ? HandLogger.resume(soloHumanId, saved.logger) : new HandLogger(soloHumanId),
  )
  const solvedRef = useRef<Fundamentals | null>(null)
  /**
   * A professional is asked about each of the human's decisions only while a
   * study aid will show the answer: it is a whole bot decision, equity
   * sampling and all.
   */
  const askPro = Boolean(soloHumanId && (options.handReview || options.hints))
  const adviceRef = useRef<Advice | null>(null)
  /** Flips once the solve has landed, so a hint worked out before it is worked out again with it. */
  const [solveReady, setSolveReady] = useState(false)
  /** The hand just finished, for the hand review. Cleared when the next one is dealt. */
  const [lastHand, setLastHand] = useState<HandRecord | null>(saved?.lastHand ?? null)

  const [state, setState] = useState<GameState | null>(() => (saved ? { ...engine.state } : null))
  const [speed, setSpeedState] = useState<Speed>(() => readEnum('poker.speed', ['slow', 'normal', 'fast'] as const, 'normal'))
  const [paused, setPaused] = useState(false)
  const [autoNextHand, setAutoNextHandState] = useState(
    () => readEnum('poker.autoNextHand', ['on', 'off'] as const, 'off') === 'on',
  )
  /** Non-null while the board is being dealt; nobody may act during it. */
  const [dealingStreet, setDealingStreet] = useState<Street | null>(null)
  const [session, setSession] = useState<SessionStats>(
    saved?.session ?? { handsPlayed: 0, netByPlayer: {}, biggestPot: 0 },
  )
  /**
   * The running max survives in a ref rather than folding into `session`
   * directly because it has to accumulate across hands while everything
   * else in `session` is a snapshot of the one that just ended — putting it
   * in state too would mean reading the previous state to update it, inside
   * a setter that also needs the engine's fresh numbers.
   */
  const biggestPotRef = useRef(saved?.session.biggestPot ?? 0)
  /** What the last save held beside the table itself. */
  const keptRef = useRef({ lastHand, session })
  /**
   * Which human's cards and controls are currently exposed on screen, in a
   * pass-and-play game. Only meaningful when there's more than one human —
   * solo play bypasses it entirely via `soloHumanId`.
   */
  const [revealedFor, setRevealedFor] = useState<string | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  /** Scales a scripted pause by the current speed, or collapses it in turbo. */
  const pace = useCallback(
    (ms: number) => (turboRef.current ? 0 : Math.round(ms * SPEED_FACTOR[speed])),
    [speed],
  )

  /**
   * Tells every agent that wants to know how the hand it just played ended.
   * Only the psychological bots do — it is what feeds tilt, and tilt is the
   * one part of a bot here that carries anything from one hand to the next.
   */
  const reportResults = useCallback(() => {
    const results = engine.state.lastResults
    if (results.length === 0) return
    const potSize = results.reduce((sum, r) => sum + r.potAmount, 0)
    if (potSize === 0) return
    for (const player of engine.state.players) {
      const agent = agents[player.id]
      if (!agent?.observeResult) continue
      const won = results.reduce(
        (sum, r) => sum + (r.winnerIds.includes(player.id) ? r.potAmount / r.winnerIds.length : 0),
        0,
      )
      agent.observeResult({ stack: player.stack, shareWon: won / potSize, potSize })
    }
  }, [engine, agents])

  const save = useCallback(() => {
    if (!onSave) return
    const { rivals, ...config } = options
    onSave({
      config,
      engine: engine.toJSON(),
      bots: bots.map((bot) => ({ profile: bot.profile, memory: bot.memory })),
      reads: opponentModel.toJSON(),
      rivals: rivals?.toJSON(),
      logger: logger?.toJSON() ?? null,
      ...keptRef.current,
    })
  }, [onSave, options, engine, bots, opponentModel, logger])

  const commit = useCallback(() => {
    setState({ ...engine.state })
    if (!engine.state.handInProgress) {
      turboRef.current = false
      reportResults()
      // Cards turned over at showdown are the one read taken from cards
      // rather than actions: what a bettor actually had (opponent-model.ts).
      const showdown = showdownOf(engine.state)
      if (showdown) opponentModel.observeShowdown(showdown)
      const record = logger?.endHand(engine.state)
      if (record) appendHand(record)
      setLastHand(record ?? null)
      options.rivals?.handEnded(engine.state, { opponentModel, humanIds, botSeats })
      for (const result of engine.state.lastResults) {
        biggestPotRef.current = Math.max(biggestPotRef.current, result.potAmount)
      }
      const session: SessionStats = {
        handsPlayed: engine.state.handNumber,
        biggestPot: biggestPotRef.current,
        netByPlayer: Object.fromEntries(
          humanIds.map((id) => {
            const player = engine.state.players.find((p) => p.id === id)
            return [id, (player?.stack ?? options.startingStack) - options.startingStack]
          }),
        ),
      }
      setSession(session)
      keptRef.current = { lastHand: record ?? null, session }
    }
    save()
  }, [save, engine, humanIds, options.startingStack, options.rivals, reportResults, opponentModel, botSeats, logger])

  /**
   * Hands every bot the solved strategy once its trained depths download.
   *
   * Two solves, a few megabytes together, loaded in the background while the
   * first hands are played on instinct alone — which is exactly what these
   * bots would do without a solve anyway:
   *
   *   - the multiway preflop book (preflop-multiway-bot.ts): before the
   *     flop, with three or more players dealt in, for the table's size and
   *     the nearest of 8/20/40/100bb;
   *   - the heads-up blueprints (blueprint-set.ts), four trained depths
   *     (10/20/40/75bb): any street, once the hand is down to two.
   *
   * The book is asked first, and wherever it has nothing (a limp, a line it
   * didn't ship) the blueprints get their turn. One of each is shared by the
   * whole table. How much each bot then leans on the answer is its own
   * profile's discipline — see psych-bot.ts.
   *
   * A file that doesn't arrive is asked for again until it does or the table
   * closes (keep-trying.ts), so a bad moment on the network costs a few hands
   * of instinct rather than the whole game.
   */
  useEffect(() => {
    if (bots.length === 0) return

    const table = new AbortController()
    const get = async <T,>(load: Load<T>): Promise<T> => {
      const file = await keepTrying(load, table.signal)
      // Null only once the table has closed, and then nothing below is wanted.
      return file ?? new Promise<T>(() => undefined)
    }
    const preflopFiles = import.meta.glob<{ default: unknown }>('../gto/holdem/preflop-*max-*.json')
    void Promise.all([
      get(() => import('../gto/holdem/blueprint-set')),
      get(() => import('../gto/holdem/preflop-multiway-bot')),
      Promise.all([
        get(() => import('../gto/holdem/blueprint-10.json')),
        get(() => import('../gto/holdem/blueprint-20.json')),
        get(() => import('../gto/holdem/blueprint-40.json')),
        get(() => import('../gto/holdem/blueprint-75.json')),
      ]),
      Promise.all(Object.values(preflopFiles).map(get)),
    ]).then(([blueprints, preflop, blueprintFiles, preflopBooks]) => {
      if (table.signal.aborted) return
      const headsUp = new blueprints.BlueprintSetBot(
        blueprintFiles.map((f) => f.default as never),
        { rng: createRng() },
      )
      const book = new preflop.MultiwayPreflopBook(preflopBooks.map((f) => f.default as never))
      const solved = firstAnswer(book, headsUp)
      for (const bot of bots) bot.useFundamentals(solved)
      solvedRef.current = solved
      setSolveReady(true)
    })
    return () => table.abort()
  }, [bots])

  /**
   * Applies an action and, when it turned a new street, holds the table still
   * long enough for the player to actually see the cards land.
   */
  const applyAndPace = useCallback(
    (action: PokerAction) => {
      const streetBefore = engine.state.street
      // Every action at the table, human or bot, goes through here — the one
      // place to feed the shared opponent model so every psych bot's read
      // stays current without each of them separately reconstructing it.
      opponentModel.observe(action, actionContext(engine.state, action.playerId))
      engine.act(action)
      const streetAfter = engine.state.street
      commit()
      if (streetAfter !== streetBefore && engine.state.handInProgress) {
        setDealingStreet(streetAfter)
      }
    },
    [engine, commit, opponentModel],
  )

  const startHand = useCallback(() => {
    clearTimer()
    turboRef.current = false
    setDealingStreet(null)
    setRevealedFor(null)
    // Rising blinds are a fact about the hand that's about to be dealt, not
    // about the engine, so this is the one line that makes a tournament a
    // tournament: mutate the config the engine is about to read, using
    // however many hands it has played so far to find the level. No engine
    // change earns its keep here — `startHand()` already re-reads
    // `state.config` from scratch every time.
    if (options.tournament) {
      const level = levelForHandsCompleted(options.tournament.structure, engine.state.handNumber)
      const { smallBlind, bigBlind, ante } = blindLevel(options.tournament.structure, level)
      engine.setBlinds({ smallBlind, bigBlind, ante })
    } else if (options.handsPerLevel) {
      const level = levelForHandsCompleted({ handsPerLevel: options.handsPerLevel }, engine.state.handNumber)
      const { smallBlind, bigBlind, ante } = options
      engine.setBlinds(risingBlinds({ smallBlind, bigBlind, ante }, level))
    }
    setLastHand(null)
    keptRef.current = { ...keptRef.current, lastHand: null }
    engine.startHand()
    logger?.startHand(engine.state)
    commit()
  }, [engine, clearTimer, commit, options, logger])

  /** The human whose action controls are currently live: revealed, and it's their turn. */
  const activeHumanId = soloHumanId ?? revealedFor

  /**
   * The solve's mix for the spot the human is in, and what a professional
   * would do there. A fresh `PRO` each time, seeing exactly what a bot in
   * that seat would see (the observation, the table's shared read), and
   * sharing nothing back: it never acts, and the table never learns it was
   * asked. Asked once per spot, so the hint on screen and the log agree.
   */
  const adviceFor = useCallback(
    (playerId: string): Advice => {
      const key = `${engine.state.handNumber}:${engine.state.actionHistory.length}:${playerId}:${solvedRef.current ? 'solved' : ''}`
      if (adviceRef.current?.key === key) return adviceRef.current
      const observation = buildObservation(engine, playerId)
      let pro: PokerAction | null = null
      if (askPro) {
        const bot = new PsychBot(PRO, options.startingStack, createRng(), opponentModel)
        if (solvedRef.current) bot.useFundamentals(solvedRef.current)
        pro = bot.decideAction(observation)
      }
      const advice = { key, book: solvedRef.current?.strategyFor(observation) ?? null, pro }
      adviceRef.current = advice
      return advice
    },
    [engine, askPro, options.startingStack, opponentModel],
  )

  const humanAct = useCallback(
    (type: ActionType, amount?: number) => {
      if (!activeHumanId) return
      // Re-lock immediately — before the device visibly changes hands, not
      // after — so nothing from this decision lingers on screen for whoever
      // it's passed to next.
      setRevealedFor(null)
      const action: PokerAction = { playerId: activeHumanId, type, amount }
      const advice = logger ? adviceFor(activeHumanId) : null
      logger?.decision(engine.state, action, advice?.book, advice?.pro)
      applyAndPace(action)
    },
    [activeHumanId, applyAndPace, logger, adviceFor, engine],
  )

  /** Called from the "pass the device" gate once the next human confirms it's them. */
  const revealCurrentPlayer = useCallback(() => {
    const current = engine.state.players[engine.state.currentPlayerIndex]
    if (current && humanIds.includes(current.id)) setRevealedFor(current.id)
  }, [engine, humanIds])

  useEffect(() => {
    if (hasStartedRef.current) return
    hasStartedRef.current = true
    // A reopened table goes on from where it was; only a new one is dealt.
    if (!engine.state.handNumber) startHand()
  }, [startHand, engine])

  // Hold the table while the board is dealt, then release it.
  useEffect(() => {
    if (dealingStreet === null || paused) return
    const timer = setTimeout(() => setDealingStreet(null), pace(DEAL_PAUSE))
    return () => clearTimeout(timer)
  }, [dealingStreet, paused, pace])

  /**
   * Runs exactly one opponent decision. Exposed so the player can single-step
   * the table while paused — the clearest possible answer to "the game is
   * playing itself".
   */
  const step = useCallback(() => {
    const current = engine.state.players[engine.state.currentPlayerIndex]
    if (!engine.state.handInProgress || !current || humanIds.includes(current.id)) return
    applyAndPace(agents[current.id].decideAction(buildObservation(engine, current.id)))
  }, [engine, agents, humanIds, applyAndPace])

  // The driver: decides what happens next and when.
  useEffect(() => {
    if (!state || paused || dealingStreet !== null) return

    if (!state.handInProgress) {
      if (!autoNextHand || !engine.canStartHand()) return
      timerRef.current = setTimeout(startHand, pace(NEXT_HAND_PAUSE))
      return () => clearTimer()
    }

    const current = state.players[state.currentPlayerIndex]
    if (!current) return

    if (current.id === activeHumanId) {
      // Arrived. A "skip to my turn" has done its job and switches itself off
      // here rather than on a timer, so the table is back at normal speed the
      // instant the decision is yours.
      if (turboRef.current === 'turn') turboRef.current = false
      return
    }

    if (humanIds.includes(current.id)) {
      // A different human is up in a pass-and-play game — wait for them to
      // confirm the device has reached them before doing anything else.
      return
    }

    // Decide first, then pause for as long as that decision deserves. Nothing
    // else can touch the engine in between — this timer is the only driver.
    const action = agents[current.id].decideAction(buildObservation(engine, current.id))
    timerRef.current = setTimeout(() => applyAndPace(action), pace(ACTION_PAUSE))
    return () => clearTimer()
  }, [
    state,
    paused,
    dealingStreet,
    autoNextHand,
    engine,
    agents,
    humanIds,
    soloHumanId,
    activeHumanId,
    pace,
    applyAndPace,
    startHand,
    clearTimer,
  ])

  useEffect(() => clearTimer, [clearTimer])

  const setSpeed = useCallback((next: Speed) => {
    setSpeedState(next)
    writeString('poker.speed', next)
  }, [])

  const setAutoNextHand = useCallback((next: boolean) => {
    setAutoNextHandState(next)
    writeString('poker.autoNextHand', next ? 'on' : 'off')
  }, [])

  const currentPlayer = state?.handInProgress ? state.players[state.currentPlayerIndex] : undefined
  const isHumanTurn = Boolean(
    activeHumanId && currentPlayer?.id === activeHumanId && dealingStreet === null && !paused,
  )

  // The hint line: worked out once the decision is the human's, in words.
  // A beat after the turn arrives rather than during the render, since
  // asking the professional is a whole bot decision; until then, and once
  // the spot has moved on, there is no hint.
  const [hintFor, setHintFor] = useState<{ key: string; hint: Hint } | null>(null)
  const spotKey = state ? `${state.handNumber}:${state.actionHistory.length}` : ''
  useEffect(() => {
    if (!options.hints || !soloHumanId || !isHumanTurn) return
    const timer = setTimeout(() => {
      const current = engine.state
      const me = current.players.find((p) => p.id === soloHumanId)
      if (!me) return
      const advice = adviceFor(soloHumanId)
      const toCall = Math.max(0, current.currentBet - me.betThisStreet)
      const mix = advice.book ? mixByKind(advice.book) : undefined
      setHintFor({
        key: `${current.handNumber}:${current.actionHistory.length}`,
        hint: {
          book: mix ? describeMix(mix, toCall, current.street) : null,
          pro: advice.pro ? describeMove(advice.pro, toCall, current.street, current.currentBet, 'would') : '',
        },
      })
    }, 0)
    return () => clearTimeout(timer)
  }, [options.hints, soloHumanId, isHumanTurn, spotKey, solveReady, engine, adviceFor])
  const hint = isHumanTurn && hintFor?.key === spotKey ? hintFor.hint : null

  /** True when it's a different human's turn than whoever is currently revealed — pass-and-play only. */
  const needsReveal = Boolean(
    !soloHumanId &&
      state?.handInProgress &&
      currentPlayer &&
      humanIds.includes(currentPlayer.id) &&
      currentPlayer.id !== revealedFor &&
      dealingStreet === null &&
      !paused,
  )

  /** True once no human left in the hand can still act — the rest plays out among bots (or one all-in vs. bots). */
  const isSpectating = Boolean(
    state?.handInProgress &&
      currentPlayer &&
      !humanIds.includes(currentPlayer.id) &&
      humanIds.every((id) => {
        const p = state.players.find((pl) => pl.id === id)
        return !p || p.folded || p.isAllIn
      }),
  )

  const skipToEnd = useCallback(() => {
    turboRef.current = 'hand'
    setDealingStreet(null)
    setPaused(false)
  }, [])

  /**
   * Fast-forwards the opponents' deliberation and stops when the action gets
   * back to you. Replaces pre-actions: rather than committing to a decision
   * before seeing the price, you skip the waiting and then decide.
   */
  const skipToMyTurn = useCallback(() => {
    turboRef.current = 'turn'
    setDealingStreet(null)
    setPaused(false)
  }, [])

  /** What the bots have learned about the solo human so far, in plain words (review/table-read.ts). */
  const readOnYou = useCallback(
    () => (soloHumanId ? describeRead(opponentModel, soloHumanId) : []),
    [opponentModel, soloHumanId],
  )

  return {
    state,
    humanIds,
    readOnYou,
    /** The hand just finished (solo), for the hand review; null while a hand is running. */
    lastHand,
    /** On your turn with hints on: the solve's mix and a professional's choice, in words. */
    hint,
    /** True for a solo game (one human vs. bots) rather than local pass-and-play. */
    isSolo: soloHumanId !== null,
    activeHumanId,
    activePlayer: state?.players.find((p) => p.id === activeHumanId),
    isHumanTurn,
    needsReveal,
    revealCurrentPlayer,
    /** Name of whoever the table is currently waiting on, if it isn't the revealed human. */
    waitingOn: currentPlayer && currentPlayer.id !== activeHumanId ? currentPlayer.name : null,
    dealingStreet,
    session,
    speed,
    setSpeed,
    paused,
    setPaused,
    step,
    skipToEnd,
    skipToMyTurn,
    isSpectating,
    autoNextHand,
    setAutoNextHand,
    startHand,
    humanAct,
    canStartHand: () => engine.canStartHand(),
  }
}

import type { PokerAction, Street } from '../../poker/game-state'
import { toCardInts } from '../../poker/fast/cards'
import type { CardInt } from '../../poker/fast/cards'
import { multiwayShowdown, type ShowdownOdds } from '../../math/equity'
import { emptyRange, type Range } from '../../math/range'
import { topPercentRange, OPEN_PERCENT } from '../../math/realization'
import { habitBonus } from './habits'
import { COMBO_A, COMBO_B, COMBO_COUNT } from '../../math/combos'
import { bucketOf, DEFAULT_BUCKETS } from '../../gto/holdem/buckets'
import type { Rng } from '../../utils/random'
import { createRng } from '../../utils/random'
import type { Agent, HandOutcome, WeightedAction } from '../agent'
import type { AIObservation } from '../observation'
import { subjectiveValue, valueOf, type Outcome, type ProspectParams } from './prospect'
import { referencePoint, type SessionState } from './accounting'
import { decayTilt, tiltEffects, tiltIntensity, updateTilt } from './tilt'
import { believedOpponentStrategy } from './level-k'
import type { PsychProfile } from './profile'
import { AVERAGE_HUMAN } from './profile'
import { BASELINES, settingOf, type OpponentModel } from './opponent-model'
import { readRanges, splitAgainstBet } from './range-reading'
import { exploitReads } from './exploits'
import { blindsFrom, sizeActions, sizeBucket } from './sizing'

/**
 * One bot, three biases, one decision rule.
 *
 * The rule is: score every legal action as a gamble and take the best one.
 * What makes it psychological rather than rational is *which* scoring
 * function — `subjectiveValue` rather than expected value — and where zero
 * sits when the payoffs are measured. Nothing in here says "call more when
 * losing" or "bet more when tilted". Those behaviours are supposed to fall
 * out, and if they have to be written down the model is not doing its job.
 *
 * Each layer enters at exactly one place:
 *
 *   level-k       decides what range the opponent is betting, and how often
 *                 they fold to a bet
 *   equity        measures the hand against that range, truthfully
 *   accounting    decides where the reference point is
 *   prospect      converts chips and probabilities into felt value
 *   tilt          scales loss aversion, inflates belief in bluffs, and
 *                 inflates belief in fold equity
 *
 * The streets still to come are priced, not searched: a showdown is valued
 * with the money that goes in later when both hands turn out good
 * (implied odds, and reverse implied odds — math/equity.ts's
 * multiwayShowdown), and every bet size on offer is valued for what folds to
 * it and what calls it. What is still missing is the opponent raising back:
 * a bet is priced as folded to or called, never re-raised.
 *
 * Bluffing is not a separate decision here. A bet with no equity wins the
 * hand when everyone folds, and that branch is already in the valuation, so
 * the bot bluffs exactly when fold equity pays for it — which is what a bluff
 * is.
 *
 * On top of all of that sits the one thing a studied player has and a
 * recreational one doesn't: a solved strategy to fall back on. Where one
 * applies (heads-up, a trained depth — see `useFundamentals`), the choice is
 * no longer "take the best-feeling action" but a blend of the solved mix and
 * that feeling, weighted by `discipline` — see `anchoredChoice`. Where none
 * applies, nothing changes.
 */

/** How wide a range a bet is assumed to be value-betting. */
const VALUE_WIDTH = 0.2
/** How wide the range is that a player takes to the flop at all. */
const CONTINUING_WIDTH = 0.45
/**
 * The share of a continuing range that is a real hand rather than a
 * bluff-catcher — the part that calls a bet whatever it thinks of the bettor.
 */
const VALUE_SHARE = VALUE_WIDTH / CONTINUING_WIDTH

/**
 * However confidently a level believes a bet is pure value — a level-0 or
 * level-1 bot's belief about a raise collapses toward "never a bluff" as
 * confidence rises toward 1 (see level-k.ts's pure best-response chain) —
 * nobody at a real table reasons with literal certainty. A belief of exactly
 * 0% makes that bot unbluffable at any price, which is a stronger claim than
 * "this player doesn't expect it" and not one the model intends to make.
 * This floors the belief actually used for equity; it does not touch the
 * level-k formulas themselves, which stay exact for their own tests.
 */
const MIN_BLUFF_BELIEF = 0.08

/**
 * Bet and raise sizes this bot considers, as a share of the pot after
 * calling. After the flop: a half, three quarters, the pot, and an overbet.
 * Before it, a 2.5 to 4.75 big blind open, and re-raises of about 2.5 to 5
 * times. Each is priced separately — what folds to it, what calls it, and
 * what calling hands it is up against — so a size is chosen for what it does,
 * not because it is the only one on offer.
 *
 * There is no smaller one on purpose. Offered a third of the pot, a player
 * who hates losing took it for most bets, and opened for the minimum
 * (docs/decisions/2027-01-01-bet-sizes.md).
 */
const BET_FRACTIONS = [0.5, 0.75, 1, 1.5]
const PREFLOP_FRACTIONS = [0.6, 0.8, 1.1, 1.5]

/** A solved first bet after the flop under this share of the pot is made at the smallest size above instead. */
const SMALL_BET = 0.45

/** The size assumed for a bet whose size can't be read (a bet described without an amount). */
const DEFAULT_BET_FRACTION = 0.6

/**
 * How big the bets on streets still to come are assumed to be, as a share of
 * the pot at the time, when both hands are good enough to put money in (see
 * math/equity.ts's multiwayShowdown). Half the pot per street is the
 * ordinary size; what it adds up to grows with how many streets are left,
 * which is the whole difference between a draw on the flop and the same
 * draw on the turn.
 */
const FUTURE_BET = 0.5

/**
 * Loss aversion is calibrated on stakes that were a real fraction of
 * someone's bankroll — lambda near 2.25 means losing 100 hurts about as
 * much as winning 225 pleases, for a 100 that actually counts. That
 * calibration does not survive being applied unscaled to a bet that costs
 * 2% of a stack the way it does to the same chip amount against a stack ten
 * times shorter: full loss aversion on a bet this small is exactly why a
 * bot folds a 300-chip raise it is getting excellent odds on, deep-stacked,
 * as readily as it would short-stacked. A facing bet at or above this
 * fraction of the stack gets the profile's calibrated lambda in full;
 * smaller ones scale it down toward 1 (indifferent), linearly.
 */
const STAKE_REFERENCE_FRACTION = 0.03

/**
 * How much of the learned aggression-bias (opponent-model.ts) actually
 * moves this bot's belief that a specific opponent's bet is a bluff. A
 * player seen betting 20 points above the balanced baseline gets read as
 * `LEARNED_BLUFF_GAIN * 0.20` more likely to be bluffing than the level-k
 * prior alone would say — a real but not overwhelming nudge, since the
 * prior still carries most of the belief and this is one extra signal on
 * top of it, not a replacement for it.
 */
const LEARNED_BLUFF_GAIN = 0.6

/**
 * How far a studied player's own read is allowed to pull them off the solved
 * strategy, in pots: at discipline 0.5, an action the read values a quarter
 * of a pot below the best one is played e^-1 as often as the anchor alone
 * would play it. Higher discipline stretches this (d / (1 - d)), so at 0.85
 * it takes a gap of well over a pot to override the book. See
 * `anchoredChoice`.
 */
const ANCHOR_TEMPERATURE = 0.25

/**
 * How much of a player's discipline survives being fully tilted. Tilt is
 * the moment a studied player stops playing what they studied — the
 * empirically observed signature is exactly the fundamentals going first —
 * so a maxed-out tilt keeps only 1 - this of it.
 */
const TILT_EROSION = 0.8

/**
 * Where the solved strategy comes from: the whole mixed strategy at a spot,
 * as real table actions, or null where no solve applies (a spot or a stack
 * depth nothing was trained at). BlueprintSetBot is the
 * real one; tests can stand in anything with the same shape.
 */
export interface Fundamentals {
  strategyFor(observation: AIObservation): WeightedAction[] | null
}

/**
 * Several solves as one: each spot is answered by the first that has
 * something to say about it — the table blueprint and the preflop trees
 * with three or more dealt in, the heads-up blueprints with two, and nothing
 * (the player's own judgement) anywhere else.
 */
export function firstAnswer(...sources: Fundamentals[]): Fundamentals {
  return {
    strategyFor(observation: AIObservation): WeightedAction[] | null {
      for (const source of sources) {
        const answer = source.strategyFor(observation)
        if (answer) return answer
      }
      return null
    },
  }
}

/**
 * The solved mix with its small first bets after the flop made bigger. How
 * often to bet, and with what, stays the solve's; hints and the hand review
 * still show its own sizes.
 */
function withoutSmallBets(book: WeightedAction[] | null, obs: AIObservation): WeightedAction[] | null {
  if (!book || obs.street === 'preflop' || obs.toCall > 0) return book
  const amount = clamp(Math.round(BET_FRACTIONS[0] * obs.potSize), obs.minRaiseTo, obs.maxRaiseTo)
  return book.map((w) =>
    w.action.type === 'bet' && (w.action.amount ?? 0) < SMALL_BET * obs.potSize ? { ...w, action: { ...w.action, amount } } : w,
  )
}

type Candidate = { action: PokerAction; outcomes: Outcome[] }

/** Chips still to go in on later streets: when both hands are strong, and when one only calls. */
type Future = { big: number; some: number }

function streetsRemaining(street: Street): number {
  switch (street) {
    case 'preflop':
      return 3
    case 'flop':
      return 2
    case 'turn':
      return 1
    case 'river':
    case 'showdown':
      return 0
  }
}

/**
 * A showdown as a gamble: winning `win` or losing down to `lose`, plus — on
 * the share of run-outs where both hands are good enough to keep betting —
 * the future money on top, won or lost with it. On the river there is no
 * future, and it is exactly the two-outcome gamble it always was.
 *
 * The big-pot outcomes are folded into one on each side, at their average
 * size, rather than kept as separate small-probability outcomes: prospect
 * theory's probability weighting is not additive, and splitting one outcome
 * into several would inflate how much it is felt for no reason but
 * bookkeeping.
 */
function showdownOutcomes(
  odds: ShowdownOdds,
  win: number,
  lose: number,
  future: Future,
  relative: (finalStack: number) => number,
): Outcome[] {
  if (future.big <= 0 && future.some <= 0) {
    return [
      { payoff: relative(win), probability: odds.equity },
      { payoff: relative(lose), probability: 1 - odds.equity },
    ]
  }
  const bigWin = odds.winBig + odds.winSome
  const bigLoss = odds.loseBig + odds.loseSome
  const outcomes: Outcome[] = [
    { payoff: relative(win), probability: odds.equity - bigWin },
    { payoff: relative(lose), probability: 1 - odds.equity - bigLoss },
  ]
  if (bigWin > 0) {
    const extra = (future.big * odds.winBig + future.some * odds.winSome) / bigWin
    outcomes.push({ payoff: relative(win + extra), probability: bigWin })
  }
  if (bigLoss > 0) {
    const extra = (future.big * odds.loseBig + future.some * odds.loseSome) / bigLoss
    outcomes.push({ payoff: relative(lose - extra), probability: bigLoss })
  }
  return outcomes
}

/**
 * What a bot just did and how hard it was to choose, for timing tells: the
 * table can make a close decision take longer than an obvious one.
 */
export interface DecisionInfo {
  action: PokerAction
  /**
   * The gap between the best option and the best of a different kind (fold
   * / check-call / bet-raise), by this bot's own valuation, in pots (see
   * `marginOf`). Small is a close call. Null when only one kind of action
   * was on the table.
   */
  margin: number | null
}

/** What a bot carries from one decision or hand to the next, for saving a table in progress. */
export interface BotMemory {
  session: SessionState
  tilt: number
  lastEquity: number
  committedThisHand: boolean
}

export class PsychBot implements Agent {
  readonly profile: PsychProfile
  private rng: Rng
  private session: SessionState
  private tilt = 0
  /** The equity behind this bot's last committing action, for judging the beat afterwards. */
  private lastEquity = 0
  private committedThisHand = false
  /** Shared across every bot at the table — see opponent-model.ts. Undefined plays exactly as before it existed. */
  private opponents?: OpponentModel
  /** The solved strategy, once there is one. Undefined, or a profile with no discipline, plays exactly as before it existed. */
  private fundamentals?: Fundamentals
  private decision: DecisionInfo | null = null

  constructor(profile: PsychProfile = AVERAGE_HUMAN, buyIn = 1000, rng: Rng = createRng(), opponents?: OpponentModel) {
    this.profile = profile
    this.rng = rng
    this.session = { buyIn, stack: buyIn }
    this.opponents = opponents
  }

  /** Current emotional state, for tests and for a future tell in the UI. */
  get tiltLevel(): number {
    return this.tilt
  }

  get memory(): BotMemory {
    return {
      session: { ...this.session },
      tilt: this.tilt,
      lastEquity: this.lastEquity,
      committedThisHand: this.committedThisHand,
    }
  }

  /** Picks up exactly where a saved table left off. */
  remember(memory: BotMemory): void {
    this.session = { ...memory.session }
    this.tilt = memory.tilt
    this.lastEquity = memory.lastEquity
    this.committedThisHand = memory.committedThisHand
  }

  /**
   * What the last `decideAction` call chose and how hard it was — for timing
   * tells. Null before the first decision.
   */
  get lastDecision(): DecisionInfo | null {
    return this.decision
  }

  /**
   * Seats this player already steaming, from something that happened before
   * this sitting — a rival who was busted last time comes back tilted.
   * `strength` is how hard that memory lands, 0..1, on the same scale as a
   * hand's jolt: 1 is a full buy-in lost as a certain favourite. The
   * profile's own sensitivity (kappa) scales it, exactly as it scales a beat
   * at the table, so a stoic player shrugs it off and a steamer arrives hot.
   * Never lowers tilt that is already there. It fades hand by hand like any
   * other tilt.
   */
  startTilted(strength: number): void {
    const tilt = this.profile.tilt.kappa * clamp01(strength)
    this.tilt = Math.max(this.tilt, tilt)
  }

  /**
   * Hands this player the solved strategy. A setter rather than a
   * constructor argument because at a real table it arrives late — the
   * trained files download in the background while the first hands are
   * already being played on instinct alone.
   */
  useFundamentals(fundamentals: Fundamentals): void {
    this.fundamentals = fundamentals
  }

  decideAction(obs: AIObservation): PokerAction {
    this.decision = null
    const me = obs.players.find((p) => p.id === obs.playerId)
    this.session.stack = me?.stack ?? this.session.stack

    const hole = toCardInts(obs.ownCards) as [CardInt, CardInt]
    const board = toCardInts(obs.communityCards)
    const stack = this.session.stack
    const pot = obs.potSize
    const toCall = obs.toCall

    const effects = tiltEffects(this.tilt)
    // Only a facing bet has a stake fraction to speak of — a contemplated
    // bet of one's own (toCall === 0) isn't scaled by this, since it isn't
    // the loss-aversion-on-a-cheap-call pattern this exists to fix.
    const stakeFraction = toCall > 0 ? toCall / Math.max(stack, 1) : STAKE_REFERENCE_FRACTION
    const stakeLambdaScale = clamp01(stakeFraction / STAKE_REFERENCE_FRACTION)
    const prospect: ProspectParams = {
      ...this.profile.prospect,
      lambda: 1 + (this.profile.prospect.lambda - 1) * effects.lambdaScale * stakeLambdaScale,
    }
    const reference = referencePoint(this.session, this.profile.accounting)

    const read = readOpponents(obs)
    const opponentPosition = (playerId: string) => obs.players.find((p) => p.id === playerId)?.position ?? null
    const setting = settingOf(obs.players.filter((p) => !p.folded).length)
    const bigBlind = obs.bigBlind ?? 0

    // How big each opponent's latest bet or raise this hand was, as a share
    // of the pot — a third of the pot and an overbet are different claims.
    const lastBetFraction = new Map<string, number>()
    for (const sized of sizeActions(obs.actionHistory, blindsFrom(obs.players, bigBlind), bigBlind, obs.street)) {
      if (sized.fraction !== null) lastBetFraction.set(sized.action.playerId, sized.fraction)
    }

    // What this bot's level believes about a bet of a given size — how often
    // it is a bluff, and how often it gets defended. Only the size relative
    // to the pot matters, so it is asked in units of a 100-chip pot.
    const believedAt = (fraction: number) =>
      believedOpponentStrategy(this.profile.level, Math.max(fraction, 0.01) * 100, 100, this.profile.confidence)

    // Whether a bet of this size is a bluff. The level-k belief at that size
    // is where it starts; a specific opponent who has been betting and
    // raising more than is normal *in this setting* has to be doing it with
    // a range that has more air in it — arithmetic, not a read on their
    // cards — and grows with how much of them has been seen
    // (opponent-model.ts). Then what they actually showed down: every river
    // bet of theirs seen at showdown at this size, value or bluff, moves the
    // belief toward what they really do — the one read taken from cards
    // rather than actions.
    const bluffBeliefFor = (playerId: string, fraction: number | null) => {
      const size = fraction ?? DEFAULT_BET_FRACTION
      const levelK = Math.max(believedAt(size).bluffFrequency, MIN_BLUFF_BELIEF) + effects.bluffBeliefBoost
      const prior = clamp01(levelK + (this.opponents?.aggressionBias(playerId, setting) ?? 0) * LEARNED_BLUFF_GAIN)
      return this.opponents ? this.opponents.showdownBluffShare(playerId, sizeBucket(size), prior) : prior
    }

    // The hand has to beat everyone still in, and they are not all telling
    // the same story. Anyone who has acted this hand is read from what they
    // did, street by street (range-reading.ts): a check-call then a check is
    // a different range from a bet-call, however the same player got there.
    //
    // With one exception, measured rather than assumed: a *bettor's* range,
    // for deciding whether to call them. Reading it from the hand needs
    // their bluff share, and reading it as too small once cost the bot 83
    // bb/100 heads-up; switching to the read range once enough of a
    // bettor's river bets had been seen at showdown measured no better than
    // not switching, six-handed (docs/combined-bot.md). So a bettor's range,
    // for calling them, stays the value-plus-air mixture below — with the
    // air share now taken from what they have shown down (bluffBeliefFor) —
    // and their read range is still used for how they'd respond to a raise.
    const ratesFor = (playerId: string) =>
      this.opponents?.postflopRates(playerId, setting) ?? { ...BASELINES[setting].postflop }
    const tracked = readRanges(obs, [...read.aggressors, ...read.callers], bluffBeliefFor, ratesFor)
    const sample = { samples: this.profile.equitySamples, rng: this.rng }
    const ranges: Range[] = []
    const participation: number[] = []
    for (const id of read.aggressors) {
      ranges.push(bettingRange(bluffBeliefFor(id, lastBetFraction.get(id) ?? null)))
      participation.push(1)
    }
    for (const id of read.callers) {
      ranges.push(tracked.get(id)!)
      participation.push(1)
    }
    for (const id of read.unknown) {
      // Someone yet to act is in the hand exactly when they hold a hand worth
      // continuing with, so one number does both jobs: how often they are
      // there, and what they have when they are. Preflop, that number has a
      // real answer per seat rather than one flat guess for everyone still to
      // act — OPEN_PERCENT (math/realization.ts) is how wide each position
      // actually opens, derived from the same equity-realization argument
      // that gives position its value in the first place. Postflop keeps the
      // flat width: OPEN_PERCENT is specifically an opening-range concept,
      // and misapplying it to "hasn't bet this street yet" on the turn would
      // be a chart used outside what it means.
      const position = obs.street === 'preflop' ? opponentPosition(id) : null
      const width = position ? OPEN_PERCENT[position] : CONTINUING_WIDTH
      ranges.push(position ? topSlice(width) : continuingRange(board))
      participation.push(width)
    }
    const now = multiwayShowdown(hole, ranges, board, { ...sample, participation })
    const equity = now.equity
    this.lastEquity = equity

    // The streets still to come, priced (math/equity.ts's multiwayShowdown):
    // when both hands end up good, more goes in, and the better one wins it.
    // Two strong hands put in what half-pot bets on every street left add up
    // to; a strong hand against one that only calls gets one of those bets.
    // Both are capped by what the players involved have behind — the stakes
    // of the hand from here, not just of this decision.
    const streetsLeft = streetsRemaining(obs.street)
    const liveOpponents = obs.players.filter((p) => !p.folded && p.id !== obs.playerId)
    const future = (potAfter: number, stackAfter: number, opponentsBehind: number): Future => {
      const cap = Math.max(0, Math.min(stackAfter, opponentsBehind))
      if (streetsLeft === 0) return { big: 0, some: 0 }
      return {
        big: Math.min(cap, (potAfter * ((1 + 2 * FUTURE_BET) ** streetsLeft - 1)) / 2),
        some: Math.min(cap, potAfter * FUTURE_BET),
      }
    }
    const deepestOpponent = Math.max(0, ...liveOpponents.map((p) => p.stack))

    // How often a bet of a given size takes it down, and what it is up
    // against when it doesn't.
    //
    // Two translations happen here. The level-k defence frequency is about a
    // bluff-catcher, because that is the hand the toy game gives its
    // defender — but a real opponent is holding a whole range, and the part
    // of it that is a genuine hand calls whatever it thinks of the bettor.
    // Reading the toy game's number as the whole range's fold rate says a
    // half-pot bet wins outright three quarters of the time, which is how a
    // bot talks itself into betting every hand it is dealt.
    //
    // Then it is worked out per opponent, from what they are actually
    // holding (range-reading.ts's splitAgainstBet): they continue with
    // anything genuinely strong on this board, plus at least the top
    // `defence` share of their own range — a capped range still defends
    // itself — chosen without knowing the hero's cards. Then the hero's own
    // cards come out of it, which is where blockers come from: holding the
    // ace of the flush suit removes their nut flushes from the part that
    // calls, so the same bluff folds them more often.
    //
    // Size enters through `defence`: the bigger the bet for the pot, the less
    // of a range can afford to defend against it (the level-k frequencies are
    // built on exactly that price), so a big bet folds out more and gets
    // called by less — and what calls it is stronger, which the equity when
    // called then measures.
    //
    // Then everybody has to fold, not just the one being bet at, which is
    // why a bluff into four players is not the same proposition as the same
    // bluff heads-up. A specific opponent seen folding to bets more (or less)
    // than is normal here moves their own share by that much.
    const opponentIds = [...read.aggressors, ...read.callers, ...read.unknown]
    const priced = new Map<string, { foldEquity: number; ifCalled: ShowdownOdds }>()
    const againstBet = (target: number) => {
      const fraction = (target - obs.currentBet) / Math.max(pot + toCall, 1)
      const defence = clamp01(VALUE_SHARE + (1 - VALUE_SHARE) * believedAt(fraction).defenceFrequency)
      const key = defence.toFixed(2)
      const cached = priced.get(key)
      if (cached) return cached
      const continuing = boardRange(CONTINUING_WIDTH * defence, board)
      let foldEquity = 1
      const calledRanges: Range[] = []
      for (const id of opponentIds) {
        const range = tracked.get(id) ?? continuingRange(board)
        const split = splitAgainstBet(range, continuing, defence, board, hole)
        const folds = split ? split.folds : 1 - defence
        const foldRead = this.opponents?.foldBias(id, setting) ?? 0
        foldEquity *= clamp01(folds + foldRead + effects.aggressionBoost)
        calledRanges.push(split?.called ?? continuing)
      }
      // The hand that calls is not the hand that was there before the bet.
      // Betting folds out the part of their range the hero was beating and
      // keeps the part beating the hero, so the called branch is measured
      // against what actually continues. Leaving this out is what makes a
      // bot a maniac: every bet looks like it either wins the pot outright or
      // goes to showdown against the same range it faced before.
      const ifCalled = multiwayShowdown(hole, calledRanges, board, {
        ...sample,
        participation: calledRanges.map(() => 1),
      })
      const result = { foldEquity, ifCalled }
      priced.set(key, result)
      return result
    }

    const candidates: Candidate[] = []
    const relative = (finalStack: number) => finalStack - reference
    const habitSpot = {
      preflop: obs.street === 'preflop',
      toCall: Math.min(toCall, stack),
      pot,
      bigBlind,
      lossAversion: this.profile.prospect.lambda,
      curiosity: this.profile.curiosity,
    }
    /** The same gamble, as a player with casual habits feels it (habits.ts). */
    const felt = (candidate: Candidate, added: number): Candidate => {
      const bonus = habitBonus(this.profile.habits ?? 0, candidate.action.type, added, habitSpot)
      return bonus === 0
        ? candidate
        : { ...candidate, outcomes: candidate.outcomes.map((o) => ({ ...o, payoff: o.payoff + bonus })) }
    }

    if (obs.legalActions.includes('fold')) {
      candidates.push({
        action: { playerId: obs.playerId, type: 'fold' },
        // Folding is the certain outcome, and being certain is exactly what
        // makes it feel worse than it is once the reference point is above
        // the stack. This line is the whole "people call too much" result.
        outcomes: [{ payoff: relative(stack), probability: 1 }],
      })
    }

    if (obs.legalActions.includes('check')) {
      candidates.push({
        action: { playerId: obs.playerId, type: 'check' },
        outcomes: showdownOutcomes(now, stack + pot, stack, future(pot, stack, deepestOpponent), relative),
      })
    }

    if (obs.legalActions.includes('call')) {
      // A short stack calls for what it has, and what a bettor put in beyond
      // that comes back to the bettor: neither can be lost nor won here.
      const pay = Math.min(toCall, stack)
      const matched = (me?.betThisStreet ?? 0) + pay
      const contested = pot - obs.players.reduce((sum, p) => sum + Math.max(p.betThisStreet - matched, 0), 0)
      const call: Candidate = {
        action: { playerId: obs.playerId, type: 'call' },
        outcomes: showdownOutcomes(
          now,
          stack + contested,
          stack - pay,
          future(contested + pay, stack - pay, deepestOpponent),
          relative,
        ),
      }
      candidates.push(felt(call, pay))
    }

    const aggressive = obs.legalActions.includes('bet')
      ? ('bet' as const)
      : obs.legalActions.includes('raise')
        ? ('raise' as const)
        : null

    /** A bet or raise to `target` chips, as a gamble — or null if it wouldn't add anything. */
    const raiseCandidate = (target: number, type: 'bet' | 'raise' | 'all-in' | null = aggressive): Candidate | null => {
      if (!type) return null
      const added = target - (me?.betThisStreet ?? 0)
      if (added <= 0) return null
      const extraCalled = Math.max(added - toCall, 0)
      const { foldEquity, ifCalled } = againstBet(target)
      const called = showdownOutcomes(
        ifCalled,
        stack + pot + extraCalled,
        stack - added,
        future(pot + added + extraCalled, stack - added, deepestOpponent - extraCalled),
        relative,
      )
      const raise: Candidate = {
        action: type === 'all-in' ? { playerId: obs.playerId, type } : { playerId: obs.playerId, type, amount: target },
        outcomes: [
          { payoff: relative(stack + pot), probability: foldEquity },
          ...called.map((o) => ({ payoff: o.payoff, probability: (1 - foldEquity) * o.probability })),
        ],
      }
      return felt(raise, added)
    }

    if (aggressive) {
      for (const fraction of obs.street === 'preflop' ? PREFLOP_FRACTIONS : BET_FRACTIONS) {
        // A size the pot can explain: raise to the current bet plus a share of
        // what would be in the middle after calling it. Sizing off the minimum
        // raise instead — which is what the heuristic bot does — compounds,
        // because the minimum is already a function of the last raise, and a
        // table of bots doing it three-bets itself all in by the fourth street.
        const target = clamp(obs.currentBet + Math.round(fraction * (pot + toCall)), obs.minRaiseTo, obs.maxRaiseTo)
        // Two fractions can clamp to the same chips; one candidate is enough.
        if (candidates.some((c) => c.action.amount === target)) continue
        const candidate = raiseCandidate(target)
        if (candidate) candidates.push(candidate)
      }
    }

    if (candidates.length === 0) {
      const forced: PokerAction = { playerId: obs.playerId, type: obs.legalActions[0] ?? 'fold' }
      this.decision = { action: forced, margin: null }
      return forced
    }

    const book = this.profile.discipline > 0 ? withoutSmallBets(this.fundamentals?.strategyFor(obs) ?? null, obs) : null
    // A read on the one opponent a solve applies to adjusts the book itself —
    // a narrow, specific correction (exploits.ts) — rather than handing more
    // of the decision to instinct.
    const villain = opponentIds.length === 1 ? opponentIds[0] : null
    const solved =
      book && villain && this.opponents
        ? exploitReads(
            book,
            toCall > 0,
            {
              aggression: this.opponents.aggressionBias(villain, 'headsUp'),
              folding: this.opponents.foldBias(villain, 'headsUp'),
            },
            equity,
          )
        : book
    let chosen: PokerAction
    let margin: number | null
    if (solved) {
      // Reads don't loosen discipline here — they already act twice, more
      // precisely: on the book, as targeted exploits (above), and on this
      // bot's own valuation (bluffBeliefFor, fold equity). See
      // docs/combined-bot.md for why a "read loosens discipline" lever was
      // tried and dropped.
      const discipline = this.profile.discipline * (1 - TILT_EROSION * tiltIntensity(this.tilt))
      const valueCandidate = (action: PokerAction): Candidate | null => {
        const own = candidates.find((c) => sameAction(c.action, action))
        if (own) return own
        if (action.type === 'bet' || action.type === 'raise') return raiseCandidate(action.amount ?? 0)
        // A book's all in, from a stack too short to raise any other way.
        return action.type === 'all-in' ? raiseCandidate(obs.maxRaiseTo, 'all-in') : null
      }
      const choice = this.anchoredChoice(candidates, solved, valueCandidate, prospect, pot + toCall, discipline)
      chosen = choice.action
      margin = choice.margin
    } else {
      chosen = bestOf(candidates, prospect).action
      margin = marginOf(candidates, prospect, pot + toCall)
    }
    this.decision = { action: chosen, margin }

    // Anything but a fold means this hand belongs to them, and a hand they
    // were in is a hand that can tilt them. Checking a monster down and
    // losing it is a bad beat too — being cheap about it does not make it
    // sting less.
    if (chosen.type !== 'fold') this.committedThisHand = true
    return chosen
  }

  /**
   * How a studied player actually decides: start from the solved strategy,
   * and move off it only as far as their own read pays for.
   *
   *   pi(a)  proportional to  anchor(a) * exp(q(a) / temperature)
   *
   * `anchor` is the solved mix with a `1 - discipline` share moved onto
   * whatever this player's own valuation likes best (their gut); `q` is that
   * valuation, in pots, relative to the best action. At discipline 0 this is
   * exactly the old argmax; at 1 it is exactly the solved strategy; in
   * between, an action the solve plays and the read likes gets played a lot,
   * one the solve plays but the read hates gets played less, and one the
   * solve never plays gets played only if it is the read's own favourite.
   *
   * This is KL-regularized play (Jacob et al. 2022, "piKL") — the form that
   * falls out of maximizing value minus a penalty for straying from a
   * reference policy, and the one built specifically to model strong players
   * who are still recognisably human rather than either a solver or a
   * gambler.
   */
  private anchoredChoice(
    candidates: Candidate[],
    solved: WeightedAction[],
    valueCandidate: (action: PokerAction) => Candidate | null,
    prospect: ProspectParams,
    potChips: number,
    discipline: number,
  ): { action: PokerAction; margin: number | null } {
    // Everything either side would consider, each valued once.
    const options: { candidate: Candidate; solvedWeight: number }[] = candidates.map((candidate) => ({
      candidate,
      solvedWeight: 0,
    }))
    for (const weighted of solved) {
      const existing = options.find((o) => sameAction(o.candidate.action, weighted.action))
      if (existing) {
        existing.solvedWeight += weighted.probability
        continue
      }
      const candidate = valueCandidate(weighted.action)
      if (candidate) options.push({ candidate, solvedWeight: weighted.probability })
    }
    const solvedTotal = options.reduce((sum, o) => sum + o.solvedWeight, 0)
    const gut = bestOf(candidates, prospect)
    const margin = marginOf(options.map((o) => o.candidate), prospect, potChips)
    if (solvedTotal <= 0 || discipline <= 0) return { action: gut.action, margin }

    const d = Math.min(discipline, 0.999)
    const temperature = ANCHOR_TEMPERATURE * (d / (1 - d))
    const scale = Math.max(valueOf(potChips, prospect), 1e-9)
    const values = options.map((o) => subjectiveValue(o.candidate.outcomes, prospect))
    const top = Math.max(...values)

    const weights = options.map((o, i) => {
      const anchor = d * (o.solvedWeight / solvedTotal) + (o.candidate === gut ? 1 - d : 0)
      return anchor * Math.exp((values[i] - top) / scale / temperature)
    })
    const total = weights.reduce((sum, w) => sum + w, 0)
    if (!(total > 0)) return { action: gut.action, margin }

    let roll = this.rng() * total
    for (let i = 0; i < options.length; i++) {
      roll -= weights[i]
      if (roll <= 0) return { action: options[i].candidate.action, margin }
    }
    return { action: options[options.length - 1].candidate.action, margin }
  }

  /**
   * How the hand ended, from this bot's point of view. Tilt needs it, and
   * tilt is the only thing that does — the strategy itself has no memory,
   * because level-k depth is a trait rather than something learned.
   */
  observeResult(outcome: HandOutcome): void {
    this.session.stack = outcome.stack
    if (!this.committedThisHand) {
      this.tilt = decayTilt(this.tilt, this.profile.tilt)
    } else {
      this.tilt = updateTilt(
        this.tilt,
        { equityWhenCommitted: this.lastEquity, shareWon: outcome.shareWon, potSize: outcome.potSize },
        this.profile.tilt,
      )
    }
    this.committedThisHand = false
    this.lastEquity = 0
  }
}

// --- reading the table -------------------------------------------------------

interface TableRead {
  /** Opponents still in who have bet or raised this hand. */
  aggressors: string[]
  /** Opponents still in who have only called or checked. */
  callers: string[]
  /** Opponents still in who have not voluntarily done anything yet. */
  unknown: string[]
}

/**
 * Who is representing what.
 *
 * The distinction that matters is between a bet and a blind. Preflop every
 * seat faces a bet it did not choose to face, and reading the big blind as
 * strength is the kind of mistake that turns a bot into a nit — folding the
 * whole table because six people are apparently betting at it. Only the
 * action history counts as information, because only it was voluntary.
 *
 * Ids, not just counts — a specific aggressor needs an identity so their
 * own learned tendencies (opponent-model.ts) can be looked up rather than
 * every aggressor this hand getting the same generic read.
 */
function readOpponents(obs: AIObservation): TableRead {
  const aggressors: string[] = []
  const callers: string[] = []
  const unknown: string[] = []
  for (const player of obs.players) {
    if (player.id === obs.playerId || player.folded) continue
    let acted = false
    let aggressive = false
    for (const action of obs.actionHistory) {
      if (action.playerId !== player.id) continue
      acted = true
      if (action.type === 'bet' || action.type === 'raise' || action.type === 'all-in') aggressive = true
    }
    if (aggressive) aggressors.push(player.id)
    else if (acted) callers.push(player.id)
    else unknown.push(player.id)
  }
  return { aggressors, callers, unknown }
}

// --- ranges ------------------------------------------------------------------

/**
 * The strongest `width` of all hands, remembered.
 *
 * Deriving one of these walks all 1326 combos against the measured strength
 * order, which is not something to do twice per decision — and the widths
 * asked for repeat constantly, because they come from a handful of level-k
 * frequencies. Rounding to the nearest percent before looking it up is what
 * makes the cache hit.
 */
const sliceCache = new Map<number, Range>()
function topSlice(width: number): Range {
  const key = Math.max(1, Math.min(100, Math.round(width * 100)))
  let range = sliceCache.get(key)
  if (!range) {
    range = topPercentRange(key / 100)
    sliceCache.set(key, range)
  }
  return range
}

let valueRange: Range | null = null
let airRange: Range | null = null

function continuingRange(board: CardInt[]): Range {
  return boardRange(CONTINUING_WIDTH, board)
}

/**
 * The top `width` share of hands — but on this specific board, not hands in
 * the abstract. `topSlice` has no way to tell a monster monotone river from
 * a dry ace-high one apart; "the top 45% of starting hands" is exactly the
 * same 45% on both. buckets.ts already solves exactly this problem for the
 * CFR blueprint — real, card-removal-correct, run-out-sampled percentile
 * strength per hand, per board — so this reuses it rather than inventing a
 * second board-texture model. The result is coarser than a true percentile
 * (DEFAULT_BUCKETS discrete levels, not 1326), which is the honest cost of
 * getting it from an equal-frequency bucketing instead of a full ranking.
 *
 * Preflop there is no board to condition on, so this is exactly `topSlice`.
 */
const boardRangeCache = new Map<string, Range>()
function boardRange(width: number, board: CardInt[]): Range {
  if (board.length === 0) return topSlice(width)

  const buckets = DEFAULT_BUCKETS
  const key = `${Math.round(width * 100)}:${[...board].sort((a, b) => a - b).join(',')}`
  const cached = boardRangeCache.get(key)
  if (cached) return cached

  // Equal-frequency buckets: the top `width` share of hands is whichever top
  // buckets add up to at least that much of the field.
  const thresholdBucket = buckets - Math.max(1, Math.round(width * buckets))
  const dead = new Set(board)
  const range = emptyRange()
  for (let id = 0; id < COMBO_COUNT; id++) {
    const a = COMBO_A[id]
    const b = COMBO_B[id]
    if (dead.has(a) || dead.has(b)) continue
    if (bucketOf([a, b], board, buckets) >= thresholdBucket) range[id] = 1
  }
  boardRangeCache.set(key, range)
  return range
}

/**
 * The range a bet represents, given how often the bettor is believed to be
 * bluffing: that share of hands they would never have played for value, the
 * rest the top of their range.
 *
 * Built as a weighted mixture rather than a widened range, because those are
 * different shapes and the difference is the point. A bluffing range is not a
 * looser value range — it is the hands at the *other* end, which is why a
 * bluff-catcher beats all of them and none of the others.
 */
function bettingRange(bluffFrequency: number): Range {
  if (!valueRange) valueRange = topSlice(VALUE_WIDTH)
  if (!airRange) {
    const value = valueRange
    const air = emptyRange()
    // Deliberately board-blind (empty board): this range only classifies
    // which combos count as "air" in the abstract, once, ever — the same
    // question on the river as on the flop. It is the value/air *mixture*
    // this produces that later gets measured against the real board, in
    // multiwayEquity — conditioning the mixture itself on the board too
    // would be doubling up on the same adjustment.
    const wide = continuingRange([])
    for (let id = 0; id < COMBO_COUNT; id++) air[id] = value[id] > 0 ? 0 : wide[id] > 0 ? 0 : 1
    airRange = air
  }

  const mixed = emptyRange()
  const valueWeight = 1 - bluffFrequency
  for (let id = 0; id < COMBO_COUNT; id++) {
    mixed[id] = valueWeight * valueRange[id] + bluffFrequency * airRange[id]
  }
  return mixed
}

/** The candidate that feels best — the first one, on a tie, so the choice never depends on anything but the values. */
function bestOf(candidates: Candidate[], prospect: ProspectParams): Candidate {
  let best = candidates[0]
  let bestValue = subjectiveValue(best.outcomes, prospect)
  for (const candidate of candidates.slice(1)) {
    const value = subjectiveValue(candidate.outcomes, prospect)
    if (value > bestValue) {
      best = candidate
      bestValue = value
    }
  }
  return best
}

/**
 * How clear the choice was: the best-feeling option against the best one of
 * a *different kind* — give up (fold), go along (check or call), or push
 * (bet, raise, all in) — in pots (the subjective value of winning the pot,
 * the unit the solve blend uses). 0 is a coin flip between, say, calling
 * and folding; 1 is "obviously this". Two sizes of the same raise don't
 * count as a hard decision: that is how much, not whether, and nobody
 * tanks over it. Null when only one kind of action was on the table.
 * Computing it never changes a decision — it consumes no randomness.
 */
function marginOf(candidates: Candidate[], prospect: ProspectParams, potChips: number): number | null {
  const bestByKind = new Map<string, number>()
  for (const candidate of candidates) {
    const kind = kindOf(candidate.action.type)
    const value = subjectiveValue(candidate.outcomes, prospect)
    bestByKind.set(kind, Math.max(bestByKind.get(kind) ?? -Infinity, value))
  }
  if (bestByKind.size < 2) return null
  const [first, second] = [...bestByKind.values()].sort((a, b) => b - a)
  return (first - second) / Math.max(valueOf(potChips, prospect), 1e-9)
}

function kindOf(type: PokerAction['type']): 'fold' | 'passive' | 'aggressive' {
  if (type === 'fold') return 'fold'
  return type === 'check' || type === 'call' ? 'passive' : 'aggressive'
}

/** Same move at the table: same type and, for a bet or raise, the same size. */
function sameAction(a: PokerAction, b: PokerAction): boolean {
  if (a.type !== b.type) return false
  if (a.type === 'bet' || a.type === 'raise') return a.amount === b.amount
  return true
}

function clamp01(x: number): number {
  return Math.min(Math.max(x, 0), 1)
}

function clamp(x: number, min: number, max: number): number {
  return Math.min(Math.max(x, min), max)
}

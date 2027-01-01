import { describe, expect, it } from 'vitest'
import { HoldemEngine } from '../../src/poker/game-engine'
import { buildObservation } from '../../src/ai/observation'
import type { Agent } from '../../src/ai/agent'
import { HeuristicBot } from '../../src/ai/heuristic-bot'
import { PsychBot } from '../../src/ai/psychology/psych-bot'
import { AVERAGE_HUMAN } from '../../src/ai/psychology/profile'
import { BlueprintBot } from '../../src/gto/holdem/blueprint-bot'
import type { BlueprintFile } from '../../src/gto/holdem/blueprint'
import blueprintFile from '../../src/gto/holdem/blueprint-20.json'
import { createRng } from '../../src/utils/random'
import { classFromLabel } from '../../src/math/combos'

const file = blueprintFile as BlueprintFile
const BIG_BLIND = 10
/** Stacks at the depth the blueprint was solved for. */
const STACK = file.options.stack * BIG_BLIND

/**
 * One hand, both seats, a named deck.
 *
 * Stacks reset every hand, so the answer is a win rate rather than a story
 * about who happened to bust first.
 */
function playHand(a: Agent, b: Agent, seed: number): number {
  const players = [
    { id: 'p0', name: 'P0', stack: STACK },
    { id: 'p1', name: 'P1', stack: STACK },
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
  return (engine.state.players[0].stack - STACK) / BIG_BLIND
}

/**
 * Duplicate scoring: every deal played twice with the seats swapped.
 *
 * Poker is mostly noise, and a straight match is a terrible way to measure a
 * strategy — the first honest run of this put a bot against a copy of itself
 * at 26 big blinds per hundred, which is a big number and was entirely luck.
 * Playing the same cards both ways cancels the deal, so what is left is the
 * difference between the two strategies, and the standard error comes back
 * with the result rather than being assumed away.
 */
function duplicate(a: Agent, b: Agent, pairs: number, base: number): { rate: number; error: number } {
  const results: number[] = []
  for (let i = 0; i < pairs; i++) {
    const seed = base * 1_000_003 + i
    // The pair is A's result holding one seat plus A's result holding the
    // other, which is the first run minus the second.
    results.push(playHand(a, b, seed) - playHand(b, a, seed))
  }
  const mean = results.reduce((sum, value) => sum + value, 0) / results.length
  const variance = results.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (results.length - 1)
  // A pair is two hands, so both the rate and its error are halved.
  return { rate: (mean / 2) * 100, error: (Math.sqrt(variance / results.length) / 2) * 100 }
}

describe('the blueprint on disk', () => {
  it('is a strategy for the game it says it is', () => {
    expect(file.options.stack).toBeGreaterThan(1)
    // Counted in the vector trainer's iterations since 2027-01-01. One of them
    // updates every hand on a board, where one of the old trainer's 400,000
    // played a single deal, so the old floor of 10,000 no longer fits.
    expect(file.iterations).toBeGreaterThanOrEqual(3_320)
    // What a short run would miss: nearly every situation has to be there.
    expect(Object.keys(file.strategy).length).toBeGreaterThan(28_000)
  })

  it('is a probability distribution at every information set', () => {
    for (const [key, thousandths] of Object.entries(file.strategy)) {
      const total = thousandths.reduce((sum, value) => sum + value, 0)
      expect(total, key).toBeGreaterThan(0)
      for (const value of thousandths) expect(value).toBeGreaterThanOrEqual(0)
    }
  })

  it('opens the good hands and folds the bad ones before the flop', () => {
    // The first decision of the hand, where the abstraction is exact: 169
    // classes, no buckets. The small blind's opening choice is fold, call,
    // then the three raises, so everything past the first two is aggression.
    const aggression = (label: string) => {
      const row = file.strategy[`0|${classFromLabel(label)}|`]
      expect(row, label).toBeDefined()
      return row.slice(2).reduce((sum, value) => sum + value, 0) / row.reduce((sum, value) => sum + value, 0)
    }
    expect(aggression('AA')).toBeGreaterThan(aggression('72o'))
    expect(aggression('KK')).toBeGreaterThan(aggression('32o'))
  })
})

describe('the blueprint at a table', () => {
  const bot = () => new BlueprintBot(file, { fallback: new HeuristicBot(createRng(9)), rng: createRng(9) })

  it('beats the heuristic bot, and holds the recreational psych bot to at least a draw', { timeout: 300_000 }, () => {
    // Both matchups in one test, because duplicate pairs are the expensive
    // part. The figures, measured over four thousand pairs rather than the
    // two thousand run here (with the 20 bb file shipped before 2027-01-01):
    //
    //   against the heuristic bot        +39.2 +/- 8.4 bb/100
    //   against the average human bot     +1.8 +/- 5.8
    //
    // The second used to be +31.4. Since the psych bot started pricing the
    // streets still to come and choosing among five bet sizes (2026-09-27),
    // the pure solve no longer beats its recreational character measurably —
    // the psychology layer is not the weak one here.
    const blueprint = bot()
    const versusHeuristic = duplicate(blueprint, new HeuristicBot(createRng(2)), 2_000, 2)
    const versusPsych = duplicate(bot(), new PsychBot(AVERAGE_HUMAN, STACK, createRng(3)), 2_000, 3)

    // The bottom of a two-sigma interval, because a poker result inside its
    // own error bar is not a result.
    expect(versusHeuristic.rate - 2 * versusHeuristic.error).toBeGreaterThan(0)
    // Against the psych bot, only that the solve doesn't measurably lose.
    expect(versusPsych.rate + 2 * versusPsych.error).toBeGreaterThan(0)

    // The translation from a real table into the abstraction is where a
    // solved strategy usually leaks, so it is worth knowing how often it
    // lands on a key the blueprint actually has. Nearly always; the fallback
    // covers the rest.
    expect(blueprint.answered / blueprint.asked).toBeGreaterThan(0.9)
  })

  it('does not beat itself', { timeout: 180_000 }, () => {
    // The control. Two copies of one strategy have no edge on each other, and
    // a harness that says otherwise is measuring its own luck.
    const { rate, error } = duplicate(bot(), bot(), 1_200, 1)
    expect(Math.abs(rate)).toBeLessThan(3 * error)
  })

  it('hands over its whole mixed strategy as legal table actions', () => {
    // The same opening spot the preflop test above reads from the file, but
    // through a real table, so what comes back has been through the
    // translation into chips rather than read straight off the abstraction.
    const players = [
      { id: 'p0', name: 'P0', stack: STACK },
      { id: 'p1', name: 'P1', stack: STACK },
    ]
    const engine = new HoldemEngine(players, { smallBlind: BIG_BLIND / 2, bigBlind: BIG_BLIND, ante: 0 }, createRng(4))
    engine.startHand()
    const actor = engine.state.players[engine.state.currentPlayerIndex]
    const observation = buildObservation(engine, actor.id)

    const strategy = bot().strategyFor(observation)
    expect(strategy).not.toBeNull()
    const total = strategy!.reduce((sum, w) => sum + w.probability, 0)
    expect(total).toBeCloseTo(1, 9)
    for (const { action, probability } of strategy!) {
      expect(probability).toBeGreaterThan(0)
      expect(observation.legalActions).toContain(action.type)
    }
    // Two abstract sizes that land on the same real bet are one action.
    const keys = strategy!.map(({ action }) => `${action.type}:${action.amount ?? ''}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('stands aside when the table is not the game it solved', () => {
    // Three-handed, so no theorem applies and it says so by not answering.
    const blueprint = bot()
    const observation = {
      playerId: 'p0',
      ownCards: [
        { rank: 'A', suit: 'hearts' },
        { rank: 'K', suit: 'spades' },
      ],
      communityCards: [],
      potSize: 15,
      players: [
        { id: 'p0', stack: 200, betThisStreet: 5, folded: false, isAllIn: false },
        { id: 'p1', stack: 190, betThisStreet: 10, folded: false, isAllIn: false },
        { id: 'p2', stack: 200, betThisStreet: 0, folded: false, isAllIn: false },
      ],
      legalActions: ['fold', 'call', 'raise'],
      street: 'preflop',
      currentBet: 10,
      toCall: 5,
      minRaiseTo: 20,
      maxRaiseTo: 200,
      actionHistory: [],
      bigBlind: 10,
    } as const
    blueprint.decideAction(observation as never)
    expect(blueprint.answered).toBe(0)
    // And it has no mixed strategy to offer anyone else either.
    expect(blueprint.strategyFor(observation as never)).toBeNull()
  })
})

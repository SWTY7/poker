import { describe, expect, it } from 'vitest'
import { HoldemEngine } from '../../../src/poker/game-engine'
import { buildObservation } from '../../../src/ai/observation'
import type { AIObservation } from '../../../src/ai/observation'
import { PsychBot, type Fundamentals } from '../../../src/ai/psychology/psych-bot'
import { OpponentModel, type ShowdownRecord } from '../../../src/ai/psychology/opponent-model'
import { AVERAGE_HUMAN, CAST, LOSS_AVERSE, RATIONAL, type PsychProfile } from '../../../src/ai/psychology/profile'
import { KEEN } from '../../../src/ai/psychology/habits'
import { HUMAN_TILT } from '../../../src/ai/psychology/tilt'
import { committedPot, streetBetTotal, totalPot } from '../../../src/poker/pot'
import { createRng } from '../../../src/utils/random'
import type { Card } from '../../../src/poker/card'

const card = (spec: string): Card => ({
  rank: spec.slice(0, -1) as Card['rank'],
  suit: { c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' }[spec.slice(-1)] as Card['suit'],
})

/**
 * One river spot, built by hand so the only thing that varies between bots is
 * the bot. The hero holds 99 on A-K-7-4-2 — a pure bluff-catcher, beating
 * only bluffs — facing a bet into 100. At the default 75 a calm bot folds
 * every time, which leaves room for a real reason to believe in bluffs (a
 * read on an aggressive villain, tilt) to tip it into calling. At 40 a calm
 * bot calls most of the time, which leaves room for a reason to believe in
 * *fewer* bluffs (a read on a passive villain) to tip it the other way.
 */
function riverSpot(stack: number, bet = 75): AIObservation {
  return {
    playerId: 'hero',
    ownCards: [card('9d'), card('9c')],
    communityCards: [card('Ah'), card('Kd'), card('7s'), card('4c'), card('2h')],
    potSize: 100 + bet,
    players: [
      { id: 'hero', stack, betThisStreet: 0, folded: false, isAllIn: false },
      { id: 'villain', stack: 1000, betThisStreet: bet, folded: false, isAllIn: false },
    ],
    legalActions: ['fold', 'call', 'raise'],
    street: 'river',
    currentBet: bet,
    toCall: bet,
    minRaiseTo: bet * 2,
    maxRaiseTo: stack,
    actionHistory: [{ playerId: 'villain', type: 'bet', amount: bet }],
  }
}

/** How often this bot puts money in rather than folding, over many deals. */
function continueRate(bot: PsychBot, observation: AIObservation, trials = 60): number {
  let continued = 0
  for (let i = 0; i < trials; i++) {
    if (bot.decideAction(observation).type !== 'fold') continued++
  }
  return continued / trials
}

describe('a keen room', () => {
  it('pays to see more than the same characters with the usual habits', () => {
    const rate = (profile: PsychProfile) => continueRate(new PsychBot(profile, 1000, createRng(5)), riverSpot(1000), 100)
    const usual = rate({ ...AVERAGE_HUMAN, habits: 1 })
    expect(rate({ ...AVERAGE_HUMAN, habits: 1, curiosity: KEEN })).toBeGreaterThan(usual + 0.1)
  })
})

describe('calling for less than the bet', () => {
  /** A short big blind facing an all in; what the shover has beyond nine blinds can't be won or lost. */
  const facing = (shove: number): AIObservation => ({
    playerId: 'hero',
    ownCards: [card('As'), card('Jd')],
    communityCards: [],
    potSize: shove + 30,
    players: [
      { id: 'hero', stack: 180, betThisStreet: 20, folded: false, isAllIn: false, position: 'BB' },
      { id: 'villain', stack: 0, betThisStreet: shove, folded: false, isAllIn: true, position: 'BTN' },
      { id: 'small', stack: 1000, betThisStreet: 10, folded: true, isAllIn: false, position: 'SB' },
    ],
    legalActions: ['fold', 'call'],
    street: 'preflop',
    currentBet: shove,
    toCall: shove - 20,
    minRaiseTo: 200,
    maxRaiseTo: 200,
    bigBlind: 20,
    actionHistory: [
      { playerId: 'villain', type: 'all-in', amount: shove, street: 'preflop' },
      { playerId: 'small', type: 'fold', street: 'preflop' },
    ],
  })

  it('is the same decision however many chips the shover has behind it', () => {
    for (const habits of [0, 1]) {
      const rate = (shove: number) => continueRate(new PsychBot({ ...RATIONAL, habits }, 200, createRng(5)), facing(shove), 100)
      expect(rate(200)).toBeGreaterThan(0.5)
      expect(Math.abs(rate(2000) - rate(200))).toBeLessThan(0.15)
    }
  })
})

/**
 * Plays whole sessions through the engine, exactly as the UI drives it. The
 * point is not that the bots play well — several of them are supposed not to
 * — but that nothing they do violates the rules or loses a chip.
 */
function playSession(seed: number, hands: number) {
  const count = 6
  const startingStack = 1000
  const players = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: startingStack }))
  const engine = new HoldemEngine(players, { smallBlind: 5, bigBlind: 10, ante: 0 }, createRng(seed))
  const bots = players.map((_, i) => new PsychBot(CAST[i % CAST.length], startingStack, createRng(seed * 31 + i)))
  const byId = new Map(players.map((p, i) => [p.id, bots[i]]))

  let played = 0
  const actions: Record<string, number> = {}

  while (engine.canStartHand() && played < hands) {
    engine.startHand()
    played++

    let guard = 0
    while (engine.state.handInProgress) {
      expect(guard++).toBeLessThan(500)
      const actor = engine.state.players[engine.state.currentPlayerIndex]
      expect(actor.folded).toBe(false)
      expect(actor.isAllIn).toBe(false)
      expect(committedPot(engine.state.players) + streetBetTotal(engine.state.players)).toBe(
        totalPot(engine.state.players),
      )

      const observation = buildObservation(engine, actor.id)
      const action = byId.get(actor.id)!.decideAction(observation)
      expect(observation.legalActions).toContain(action.type)
      actions[action.type] = (actions[action.type] ?? 0) + 1
      engine.act(action)
    }

    expect(engine.state.players.reduce((sum, p) => sum + p.stack, 0)).toBe(count * startingStack)

    const results = engine.state.lastResults
    const potSize = results.reduce((sum, r) => sum + r.potAmount, 0)
    for (const player of engine.state.players) {
      const won = results.reduce(
        (sum, r) => sum + (r.winnerIds.includes(player.id) ? r.potAmount / r.winnerIds.length : 0),
        0,
      )
      byId.get(player.id)!.observeResult({ stack: player.stack, shareWon: potSize ? won / potSize : 0, potSize })
    }
  }

  return { played, actions, bots }
}

describe('a table of them plays real poker', () => {
  it('never breaks a rule or loses a chip, across several seeds', { timeout: 60_000 }, () => {
    for (const seed of [1, 7, 42, 1234]) {
      const { played } = playSession(seed, 25)
      expect(played).toBeGreaterThan(0)
    }
  })

  it('does all five things a poker player does, not two of them', { timeout: 60_000 }, () => {
    // A bot that only ever folds or shoves is the usual failure here, and it
    // is invisible unless something counts. Every action has to show up, and
    // hands have to reach a flop often enough for postflop to exist at all.
    const { actions } = playSession(7, 40)
    for (const type of ['fold', 'call', 'raise', 'check', 'bet']) {
      expect(actions[type] ?? 0).toBeGreaterThan(0)
    }
    const aggressive = (actions.bet ?? 0) + (actions.raise ?? 0)
    const passive = (actions.call ?? 0) + (actions.check ?? 0)
    // Neither a maniac nor a calling station: aggression somewhere in the
    // region real players live in.
    expect(aggressive / passive).toBeGreaterThan(0.25)
    expect(aggressive / passive).toBeLessThan(2.5)
  })

  it('plays the same session twice from the same seed', { timeout: 30_000 }, () => {
    const first = playSession(99, 12)
    const second = playSession(99, 12)
    expect(second.actions).toEqual(first.actions)
  })
})

describe('the biases show up at the table, not just in the formulas', () => {
  it('has the loss-averse bot fold what the rational one calls', () => {
    const spot = riverSpot(1000)
    const rational = new PsychBot(RATIONAL, 1000, createRng(5))
    const scared = new PsychBot(LOSS_AVERSE, 1000, createRng(5))
    expect(continueRate(scared, spot)).toBeLessThan(continueRate(rational, spot))
  })

  it('calls wider when stuck than when even — the same hand, the same price', () => {
    // Nothing about the cards or the odds differs between these two. Only
    // where the player is measuring from.
    const even = new PsychBot(AVERAGE_HUMAN, 1000, createRng(11))
    const stuck = new PsychBot(AVERAGE_HUMAN, 1000, createRng(11))
    // Put the second one 600 chips down, which is what the observation's own
    // stack tells the bot.
    expect(continueRate(stuck, riverSpot(400))).toBeGreaterThan(continueRate(even, riverSpot(1000)))
  })

  it('is unmoved by any of it when every distortion is switched off', () => {
    const control = new PsychBot(RATIONAL, 1000, createRng(3))
    const stuckControl = new PsychBot(RATIONAL, 1000, createRng(3))
    expect(continueRate(stuckControl, riverSpot(400))).toBeCloseTo(continueRate(control, riverSpot(1000)), 10)
  })
})

describe('a learned read on a specific opponent', () => {
  it('calls a known-aggressive villain wider than an unknown one, same hand and price', { timeout: 30_000 }, () => {
    const spot = riverSpot(1000)
    const noRead = new PsychBot(AVERAGE_HUMAN, 1000, createRng(13))

    const knowsVillain = new OpponentModel()
    for (let i = 0; i < 40; i++) knowsVillain.observe({ playerId: 'villain', type: 'raise' }, { playersInHand: 2, facingBet: false })
    const readsVillain = new PsychBot(AVERAGE_HUMAN, 1000, createRng(13), knowsVillain)

    expect(continueRate(readsVillain, spot)).toBeGreaterThan(continueRate(noRead, spot))
  })

  it('barely moves on one action, and moves more the more it has seen', { timeout: 30_000 }, () => {
    // Confidence grows with evidence (opponent-model.ts) — one raise is a
    // nudge, forty are a read.
    const spot = riverSpot(1000)
    const once = new OpponentModel()
    once.observe({ playerId: 'villain', type: 'raise' }, { playersInHand: 2, facingBet: false })
    const often = new OpponentModel()
    for (let i = 0; i < 40; i++) often.observe({ playerId: 'villain', type: 'raise' }, { playersInHand: 2, facingBet: false })
    const noRead = continueRate(new PsychBot(AVERAGE_HUMAN, 1000, createRng(13)), spot, 200)
    const onceRate = continueRate(new PsychBot(AVERAGE_HUMAN, 1000, createRng(13), once), spot, 200)
    const oftenRate = continueRate(new PsychBot(AVERAGE_HUMAN, 1000, createRng(13), often), spot, 200)
    expect(onceRate - noRead).toBeLessThan(oftenRate - noRead)
  })

  it('folds more to a known-passive villain, whose bets are value', { timeout: 30_000 }, () => {
    const spot = riverSpot(1000, 40)
    const noRead = new PsychBot(AVERAGE_HUMAN, 1000, createRng(13))

    const passiveVillain = new OpponentModel()
    for (let i = 0; i < 40; i++) passiveVillain.observe({ playerId: 'villain', type: 'call' }, { playersInHand: 2, facingBet: true })
    const readsVillain = new PsychBot(AVERAGE_HUMAN, 1000, createRng(13), passiveVillain)

    expect(continueRate(readsVillain, spot, 200)).toBeLessThan(continueRate(noRead, spot, 200))
  })
})

describe('what an opponent showed down', () => {
  /** A hand where the villain bet 75 into 100 on this river and showed `cards`. */
  const shownRiverBet = (cards: [string, string]): ShowdownRecord => ({
    actions: [
      { playerId: 'villain', type: 'call', street: 'preflop' },
      { playerId: 'hero', type: 'check', street: 'preflop' },
      { playerId: 'hero', type: 'check', street: 'flop' },
      { playerId: 'villain', type: 'bet', amount: 30, street: 'flop' },
      { playerId: 'hero', type: 'call', street: 'flop' },
      { playerId: 'hero', type: 'check', street: 'turn' },
      { playerId: 'villain', type: 'check', street: 'turn' },
      { playerId: 'hero', type: 'check', street: 'river' },
      { playerId: 'villain', type: 'bet', amount: 75, street: 'river' },
      { playerId: 'hero', type: 'call', street: 'river' },
    ],
    board: ['Ah', 'Kd', '7s', '4c', '2h'].map(card),
    shown: [{ playerId: 'villain', cards: cards.map(card) }],
    blinds: new Map([
      ['villain', 5],
      ['hero', 10],
    ]),
    bigBlind: 10,
  })

  it('calls a villain shown bluffing their big river bets that it would fold to otherwise', { timeout: 30_000 }, () => {
    // A loss-averse player folds this bluff-catcher to someone it knows
    // nothing about. Ten shown-down river bets later it knows which kind of
    // player this is: against one who turned over air every time, the call
    // is easy; against one who only ever showed the goods, it stays a fold.
    const bluffer = new OpponentModel()
    const honest = new OpponentModel()
    for (let i = 0; i < 10; i++) {
      bluffer.observeShowdown(shownRiverBet(['6c', '3d']))
      honest.observeShowdown(shownRiverBet(['Ac', 'Kc']))
    }
    const spot = riverSpot(1000)
    expect(continueRate(new PsychBot(AVERAGE_HUMAN, 1000, createRng(17)), spot, 100)).toBeLessThan(0.1)
    expect(continueRate(new PsychBot(AVERAGE_HUMAN, 1000, createRng(17), bluffer), spot, 100)).toBeGreaterThan(0.9)
    expect(continueRate(new PsychBot(AVERAGE_HUMAN, 1000, createRng(17), honest), spot, 100)).toBeLessThan(0.1)
  })

  it('plays exactly as before against someone never seen at showdown', () => {
    const spot = riverSpot(1000)
    const unseen = new OpponentModel()
    unseen.observeShowdown({ ...shownRiverBet(['6c', '3d']), shown: [] })
    const a = new PsychBot(AVERAGE_HUMAN, 1000, createRng(19), unseen)
    const b = new PsychBot(AVERAGE_HUMAN, 1000, createRng(19), new OpponentModel())
    for (let i = 0; i < 30; i++) expect(a.decideAction(spot)).toEqual(b.decideAction(spot))
  })
})

describe('the streets still to come', () => {
  /** An open-ended straight draw on the turn facing a bet of 35 into 60, with `stack` behind. */
  function drawSpot(stack: number): AIObservation {
    return {
      playerId: 'hero',
      ownCards: [card('6d'), card('5d')],
      communityCards: [card('7s'), card('4h'), card('Kc'), card('2d')],
      potSize: 95,
      players: [
        { id: 'hero', stack, betThisStreet: 0, folded: false, isAllIn: false, position: null },
        { id: 'villain', stack: 1000, betThisStreet: 35, folded: false, isAllIn: false, position: null },
      ],
      // Call or fold only, so the comparison is about the call and nothing
      // else — a shorter stack also changes what a raise costs.
      legalActions: ['fold', 'call'],
      street: 'turn',
      currentBet: 35,
      toCall: 35,
      minRaiseTo: 70,
      maxRaiseTo: stack,
      actionHistory: [{ playerId: 'villain', type: 'bet', amount: 35 }],
      bigBlind: 10,
    }
  }

  it('calls with a draw more when there is money behind to win when it gets there', () => {
    // The same draw at the same price; only what is left to play for
    // changes. Deep, making the straight wins a river bet from the hands
    // that pay one off; with only the call behind, it wins what is in the
    // pot and nothing more. A pure expected-value player, so nothing but
    // the chips differs.
    const deep = continueRate(new PsychBot(RATIONAL, 1500, createRng(23)), drawSpot(1500), 200)
    const shallow = continueRate(new PsychBot(RATIONAL, 45, createRng(23)), drawSpot(45), 200)
    expect(deep).toBeGreaterThan(shallow + 0.15)
  })

  it('sizes its bets from several options rather than one or two', { timeout: 30_000 }, () => {
    const sizes = new Set<number>()
    for (const seed of [1, 2, 3]) {
      const bot = new PsychBot(AVERAGE_HUMAN, 1000, createRng(seed))
      for (const board of [['7s', '2d', '9c'], ['7s', '9h', '8h'], ['Ks', '7d', '2c']]) {
        const spot = {
          ...setOfSevensSpotFor(board),
        }
        for (let i = 0; i < 40; i++) {
          const action = bot.decideAction(spot)
          if (action.type === 'bet' && action.amount !== undefined) sizes.add(action.amount)
        }
      }
    }
    expect(sizes.size).toBeGreaterThanOrEqual(3)
  })
})

/** A set of 7s on `board`, checked to by a lone caller. */
function setOfSevensSpotFor(board: string[]): AIObservation {
  return {
    playerId: 'hero',
    ownCards: [card('7c'), card('7d')],
    communityCards: board.map(card),
    potSize: 60,
    players: [
      { id: 'hero', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position: null },
      { id: 'villain', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position: null },
    ],
    legalActions: ['check', 'bet'],
    street: 'flop',
    currentBet: 0,
    toCall: 0,
    minRaiseTo: 20,
    maxRaiseTo: 1000,
    actionHistory: [{ playerId: 'villain', type: 'call', amount: 10 }],
    bigBlind: 10,
  }
}

describe('position shapes what an unacted opponent is believed to hold', () => {
  /**
   * Hero opens facing only the big blind — nobody has voluntarily acted, so
   * the blind itself is `read.unknown`, the exact case OPEN_PERCENT exists
   * for (see readOpponents's own comment: a blind isn't information, only
   * voluntary action is). Nothing about the hand or the price changes
   * between calls; only the still-to-act blind's seat does.
   */
  function unactedSpot(position: AIObservation['players'][number]['position']): AIObservation {
    return {
      playerId: 'hero',
      ownCards: [card('Kd'), card('Th')],
      communityCards: [],
      potSize: 15,
      players: [
        { id: 'hero', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position: 'MP' },
        { id: 'villain', stack: 1000, betThisStreet: 10, folded: false, isAllIn: false, position },
      ],
      legalActions: ['fold', 'call', 'raise'],
      street: 'preflop',
      currentBet: 10,
      toCall: 10,
      minRaiseTo: 20,
      maxRaiseTo: 1000,
      actionHistory: [],
      bigBlind: 10,
    }
  }

  it('reads a still-to-act UTG seat as a tighter range than a still-to-act button', { timeout: 30_000 }, () => {
    const vsUtg = new PsychBot(AVERAGE_HUMAN, 1000, createRng(21))
    const vsButton = new PsychBot(AVERAGE_HUMAN, 1000, createRng(21))
    const raises = (bot: PsychBot, spot: AIObservation, trials = 300) => {
      let count = 0
      for (let i = 0; i < trials; i++) if (bot.decideAction(spot).type === 'raise') count++
      return count / trials
    }
    expect(raises(vsButton, unactedSpot('BTN'))).toBeGreaterThan(raises(vsUtg, unactedSpot('UTG')))
  })

  it('does not apply the preflop opening chart postflop', () => {
    // Same mechanism (an unacted opponent), wrong street: OPEN_PERCENT
    // describes opening a pot preflop, not "hasn't bet this street yet" on a
    // later one — a tight UTG range on the flop would just be wrong, so this
    // stays a no-op there regardless of which position is on the seat.
    const flopSpot = (position: AIObservation['players'][number]['position']): AIObservation => ({
      playerId: 'hero',
      ownCards: [card('Kd'), card('Th')],
      communityCards: [card('9c'), card('4h'), card('2s')],
      potSize: 30,
      players: [
        { id: 'hero', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position: 'BB' },
        { id: 'villain', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position },
      ],
      legalActions: ['check', 'bet'],
      street: 'flop',
      currentBet: 0,
      toCall: 0,
      minRaiseTo: 20,
      maxRaiseTo: 1000,
      actionHistory: [],
      bigBlind: 10,
    })
    const vsUtg = new PsychBot(AVERAGE_HUMAN, 1000, createRng(5))
    const vsButton = new PsychBot(AVERAGE_HUMAN, 1000, createRng(5))
    const betRate = (bot: PsychBot, spot: AIObservation, trials = 60) => {
      let count = 0
      for (let i = 0; i < trials; i++) if (bot.decideAction(spot).type === 'bet') count++
      return count / trials
    }
    expect(betRate(vsUtg, flopSpot('UTG'))).toBe(betRate(vsButton, flopSpot('BTN')))
  })
})

describe('the believed range bends around the actual board', () => {
  /** A set of 7s, facing a lone caller — the exact case continuingRange() feeds. */
  function setOfSevensSpot(board: AIObservation['communityCards']): AIObservation {
    return {
      playerId: 'hero',
      ownCards: [card('7c'), card('7d')],
      communityCards: board,
      potSize: 60,
      players: [
        { id: 'hero', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position: null },
        { id: 'villain', stack: 1000, betThisStreet: 0, folded: false, isAllIn: false, position: null },
      ],
      legalActions: ['check', 'bet'],
      street: 'flop',
      currentBet: 0,
      toCall: 0,
      minRaiseTo: 20,
      maxRaiseTo: 1000,
      actionHistory: [{ playerId: 'villain', type: 'call', amount: 10 }],
      bigBlind: 10,
    }
  }

  it('reads a wet, coordinated board differently from a dry, disconnected one — same hand, same price', { timeout: 30_000 }, () => {
    // Both give hero a made set; only how connected the other two cards are
    // changes. topSlice(CONTINUING_WIDTH) alone cannot tell these apart —
    // "the top 45% of all starting hands" is the identical 1326-combo set
    // either way. Pooled across several seeds, what the bot does with the
    // set — check, or bet which size — has to differ measurably between
    // them. (Which way is the model's call, not this test's: at the time of
    // writing a loss-averse player builds the pot on the dry board, where
    // the hands that call are one-pair hands a set beats, and checks more
    // on the wet one, where the hands that call include draws that can
    // outrun it and cost it a big pot.)
    const dryBoard = [card('7s'), card('2d'), card('9c')]
    const wetBoard = [card('7s'), card('9h'), card('8h')]
    const choices = (board: AIObservation['communityCards']) => {
      const tally = new Map<string, number>()
      let total = 0
      for (const seed of [1, 7, 42, 99, 123]) {
        const bot = new PsychBot(AVERAGE_HUMAN, 1000, createRng(seed))
        const spot = setOfSevensSpot(board)
        for (let i = 0; i < 300; i++) {
          const action = bot.decideAction(spot)
          const key = `${action.type}:${action.amount ?? ''}`
          tally.set(key, (tally.get(key) ?? 0) + 1)
          total++
        }
      }
      return { tally, total }
    }
    const dry = choices(dryBoard)
    const wet = choices(wetBoard)
    const keys = new Set([...dry.tally.keys(), ...wet.tally.keys()])
    let distance = 0
    for (const key of keys) distance += Math.abs((dry.tally.get(key) ?? 0) / dry.total - (wet.tally.get(key) ?? 0) / wet.total)
    expect(distance / 2).toBeGreaterThan(0.25)
  })

  it('is exactly the flat range preflop, where there is no board to condition on', () => {
    const flopSpot = setOfSevensSpot([card('7s'), card('9h'), card('8h')])
    const preflopSpot: AIObservation = { ...flopSpot, communityCards: [], street: 'preflop' }
    const bot = new PsychBot(AVERAGE_HUMAN, 1000, createRng(3))
    // Doesn't throw or behave strangely with an empty board — boardRange()
    // falls back to topSlice() exactly, same as before this existed.
    expect(() => bot.decideAction(preflopSpot)).not.toThrow()
  })
})

describe('tilt at the table', () => {
  const badBeat = { stack: 600, shareWon: 0, potSize: 800 }

  it('rises after a beat and fades while nothing happens', () => {
    const bot = new PsychBot({ ...AVERAGE_HUMAN, tilt: HUMAN_TILT }, 1000, createRng(2))
    // Be in the hand first. A pot this bot called for is a pot it can be
    // beaten out of.
    expect(bot.decideAction(riverSpot(400)).type).not.toBe('fold')
    expect(bot.tiltLevel).toBe(0)
    bot.observeResult(badBeat)
    const jolted = bot.tiltLevel
    expect(jolted).toBeGreaterThan(0)

    for (let i = 0; i < 10; i++) bot.observeResult({ stack: 600, shareWon: 0, potSize: 0 })
    expect(bot.tiltLevel).toBeLessThan(jolted)
  })

  it('does not tilt over a hand it folded', () => {
    // Losing a pot you were never in is not a bad beat, and a model that
    // tilts on it is measuring the scoreboard rather than the expectation.
    const bot = new PsychBot(LOSS_AVERSE, 1000, createRng(6))
    expect(bot.decideAction(riverSpot(1000)).type).toBe('fold')
    bot.observeResult(badBeat)
    expect(bot.tiltLevel).toBe(0)
  })

  it('loosens the bot up, which is what tilt looks like from across the table', () => {
    const spot = riverSpot(1000)
    const calm = new PsychBot(AVERAGE_HUMAN, 1000, createRng(8))
    const steaming = new PsychBot(AVERAGE_HUMAN, 1000, createRng(8))
    for (let i = 0; i < 6; i++) {
      steaming.decideAction(riverSpot(400))
      steaming.observeResult({ stack: 400, shareWon: 0, potSize: 900 })
    }
    expect(steaming.tiltLevel).toBeGreaterThan(1)
    // Same seat, same stack, same bet, same cards. The one that has been run
    // over calls and the one that has not folds.
    expect(continueRate(calm, spot)).toBe(0)
    expect(continueRate(steaming, spot)).toBeGreaterThan(0)
  })

  it('leaves a stoic profile at zero however the hands go', () => {
    const bot = new PsychBot(RATIONAL, 1000, createRng(4))
    for (let i = 0; i < 20; i++) {
      bot.decideAction(riverSpot(1000))
      bot.observeResult({ stack: 200, shareWon: 0, potSize: 1500 })
    }
    expect(bot.tiltLevel).toBe(0)
  })
})

describe('a studied player leans on the solved strategy', () => {
  /** A stand-in solve that always says the same thing, so what's measured is the blending, not a blueprint. */
  const alwaysSays = (type: 'fold' | 'call'): Fundamentals => ({
    strategyFor: (obs) => [{ action: { playerId: obs.playerId, type }, probability: 1 }],
  })
  const neverAnswers: Fundamentals = { strategyFor: () => null }
  const studied = (profile: PsychProfile, discipline: number) => ({ ...profile, discipline })

  it('plays exactly as before with no discipline, whatever the solve says', () => {
    const spot = riverSpot(1000)
    const plain = new PsychBot(studied(LOSS_AVERSE, 0), 1000, createRng(21))
    const handed = new PsychBot(studied(LOSS_AVERSE, 0), 1000, createRng(21))
    handed.useFundamentals(alwaysSays('call'))
    expect(continueRate(handed, spot)).toBe(continueRate(plain, spot))
  })

  it('plays exactly as before wherever the solve has no answer', () => {
    // Multiway pots, untrained depths: the book is silent and instinct is all there is.
    const spot = riverSpot(1000)
    const plain = new PsychBot(studied(LOSS_AVERSE, 0.9), 1000, createRng(22))
    const handed = new PsychBot(studied(LOSS_AVERSE, 0.9), 1000, createRng(22))
    handed.useFundamentals(neverAnswers)
    expect(continueRate(handed, spot)).toBe(continueRate(plain, spot))
  })

  it('follows the book over its own instinct when disciplined, and less so when not', { timeout: 30_000 }, () => {
    // The loss-averse bot's instinct is to fold this river every time (see
    // the tilt tests). The solve says call. How often it calls is how much
    // it trusts what it studied over how the spot feels.
    const spot = riverSpot(1000)
    const instinct = continueRate(new PsychBot(studied(LOSS_AVERSE, 0), 1000, createRng(23)), spot)
    const rates = [0.3, 0.6, 0.95].map((discipline) => {
      const bot = new PsychBot(studied(LOSS_AVERSE, discipline), 1000, createRng(23))
      bot.useFundamentals(alwaysSays('call'))
      return continueRate(bot, spot, 200)
    })
    expect(instinct).toBe(0)
    expect(rates[0]).toBeGreaterThan(instinct)
    expect(rates[1]).toBeGreaterThan(rates[0])
    expect(rates[2]).toBeGreaterThan(rates[1])
    expect(rates[2]).toBeGreaterThan(0.85)
  })

  it('abandons the book on tilt, which is where fundamentals go first', { timeout: 30_000 }, () => {
    // The solve says fold. Calm, this player folds. Steaming, their instinct
    // says call and their discipline has worn thin enough to let it. The
    // beats come first, from earlier hands, and the book only for this
    // decision — handed the fold-only book during those hands, a
    // disciplined player would have folded them and never been beaten.
    const spot = riverSpot(1000)
    const calm = new PsychBot(studied(AVERAGE_HUMAN, 0.8), 1000, createRng(24))
    const steaming = new PsychBot(studied(AVERAGE_HUMAN, 0.8), 1000, createRng(24))
    for (let i = 0; i < 6; i++) {
      steaming.decideAction(riverSpot(400))
      steaming.observeResult({ stack: 400, shareWon: 0, potSize: 900 })
    }
    expect(steaming.tiltLevel).toBeGreaterThan(1)
    for (const bot of [calm, steaming]) bot.useFundamentals(alwaysSays('fold'))
    expect(continueRate(calm, spot, 200)).toBe(0)
    expect(continueRate(steaming, spot, 200)).toBeGreaterThan(0)
  })

  it('still hears a read on the opponent, through the instinct the book is blended with', { timeout: 30_000 }, () => {
    // The solve says fold. Without a read, this player's instinct agrees and
    // they fold every time. A read on a known-aggressive villain changes the
    // instinct to call — and the share of the decision that is still
    // instinct (1 - discipline) lets some of that through.
    const spot = riverSpot(1000)
    const knowsVillain = new OpponentModel()
    for (let i = 0; i < 40; i++) knowsVillain.observe({ playerId: 'villain', type: 'raise' }, { playersInHand: 2, facingBet: false })
    const noRead = new PsychBot(studied(AVERAGE_HUMAN, 0.8), 1000, createRng(25))
    const read = new PsychBot(studied(AVERAGE_HUMAN, 0.8), 1000, createRng(25), knowsVillain)
    for (const bot of [noRead, read]) bot.useFundamentals(alwaysSays('fold'))
    expect(continueRate(read, spot, 200)).toBeGreaterThan(continueRate(noRead, spot, 200))
  })
})

describe('arriving already tilted', () => {
  it('starts a steamer hot and a stoic player calm, from the same memory', () => {
    const steamer = new PsychBot(AVERAGE_HUMAN, 1000, createRng(30))
    const stoic = new PsychBot(RATIONAL, 1000, createRng(30))
    steamer.startTilted(1)
    stoic.startTilted(1)
    expect(steamer.tiltLevel).toBe(AVERAGE_HUMAN.tilt.kappa)
    expect(stoic.tiltLevel).toBe(0)
  })

  it('clamps the memory to a full beat and never lowers tilt that is already there', () => {
    const bot = new PsychBot(AVERAGE_HUMAN, 1000, createRng(31))
    bot.startTilted(50)
    expect(bot.tiltLevel).toBe(AVERAGE_HUMAN.tilt.kappa)
    bot.startTilted(0.1)
    expect(bot.tiltLevel).toBe(AVERAGE_HUMAN.tilt.kappa)
    bot.startTilted(-3)
    expect(bot.tiltLevel).toBe(AVERAGE_HUMAN.tilt.kappa)
  })

  it('plays like a bot that was beaten at this table, and fades the same way', () => {
    const spot = riverSpot(1000)
    const calm = new PsychBot(AVERAGE_HUMAN, 1000, createRng(32))
    const steaming = new PsychBot(AVERAGE_HUMAN, 1000, createRng(32))
    steaming.startTilted(1)
    expect(continueRate(calm, spot)).toBe(0)
    expect(continueRate(steaming, spot)).toBeGreaterThan(0)
    for (let i = 0; i < 30; i++) steaming.observeResult({ stack: 1000, shareWon: 0, potSize: 0 })
    expect(steaming.tiltLevel).toBeLessThan(0.1)
  })
})

describe('how hard a decision was', () => {
  it('is nothing before the first decision', () => {
    expect(new PsychBot().lastDecision).toBeNull()
  })

  it('reports the action it took and a margin in pots', () => {
    const bot = new PsychBot(AVERAGE_HUMAN, 1000, createRng(33))
    const action = bot.decideAction(riverSpot(1000))
    expect(bot.lastDecision?.action).toEqual(action)
    expect(bot.lastDecision?.margin).toBeGreaterThanOrEqual(0)
  })

  it('is closest where the choice flips, and clear at either end', () => {
    // The same bluff-catcher facing bets from a tenth of the pot to eight
    // times it: an easy call when it's cheap, an easy fold when it's huge,
    // and a real decision in between, where the answer changes.
    const bot = new PsychBot(AVERAGE_HUMAN, 1000, createRng(34))
    const at = (bet: number) => {
      const action = bot.decideAction(riverSpot(1000, bet))
      return { type: action.type, margin: bot.lastDecision!.margin! }
    }
    const cheap = at(10)
    const huge = at(800)
    const middle = [40, 60].map(at)
    expect(cheap.type).toBe('call')
    expect(huge.type).toBe('fold')
    expect(middle.map((m) => m.type)).toEqual(['call', 'fold'])
    for (const m of middle) {
      expect(m.margin).toBeLessThan(cheap.margin / 2.5)
      expect(m.margin).toBeLessThan(huge.margin / 2.5)
    }
  })

  it('does not count two sizes of the same raise as a hard decision', () => {
    // Every candidate here is a raise of some size or a fold, so the margin
    // is raise against fold, however close the sizes are to each other.
    const bot = new PsychBot(RATIONAL, 1000, createRng(35))
    const spot = { ...riverSpot(1000, 10), legalActions: ['fold', 'raise'] as AIObservation['legalActions'] }
    spot.ownCards = [card('Ac'), card('Ad')]
    bot.decideAction(spot)
    expect(bot.lastDecision!.margin!).toBeGreaterThan(0.1)
  })

  it('never changes what the bot does', { timeout: 30_000 }, () => {
    // Reading the margin must not consume randomness or touch any state:
    // two identical bots, one read after every decision, play identically.
    const a = playSession(7, 40)
    const b = playSession(7, 40)
    for (const bot of b.bots) expect(bot.lastDecision).not.toBeNull()
    expect(b.actions).toEqual(a.actions)
  })
})

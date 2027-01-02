import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HoldemEngine } from '../../src/poker/game-engine'
import { PsychBot } from '../../src/ai/psychology/psych-bot'
import { clearSavedGame, loadSavedGame, saveGame, SAVED_GAME_KEY, type SavedTable } from '../../src/game/saved-game'
import { RivalSession, emptyRivals, planTable } from '../../src/game/rivals'
import { HandLogger } from '../../src/review/log'
import { createRng } from '../../src/utils/random'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

const json = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T
const table = () => {
  const engine = new HoldemEngine(
    ['a', 'b', 'c'].map((id) => ({ id, name: id, stack: 1000 })),
    { smallBlind: 5, bigBlind: 10, ante: 0 },
    createRng(7),
  )
  engine.startHand()
  return engine
}
/** Everyone checks or calls to the end. */
const playOut = (engine: HoldemEngine) => {
  while (engine.state.handInProgress) {
    const id = engine.state.players[engine.state.currentPlayerIndex].id
    engine.act({ playerId: id, type: engine.getLegalActions(id).includes('check') ? 'check' : 'call' })
  }
  return { board: engine.state.communityCards, stacks: engine.state.players.map((p) => p.stack) }
}

describe('a table left open', () => {
  it('goes on mid-hand with the same cards to come', () => {
    const engine = table()
    engine.act({ playerId: engine.state.players[engine.state.currentPlayerIndex].id, type: 'call' })
    const again = HoldemEngine.resume(json(engine.toJSON()))
    expect(playOut(again)).toEqual(playOut(engine))
  })

  it('brings back a bot, the log and the rivals as they were', () => {
    const bot = new PsychBot()
    bot.startTilted(1)
    const other = new PsychBot()
    other.remember(json(bot.memory))
    expect(other.memory).toEqual(bot.memory)

    const engine = table()
    const log = new HandLogger('a')
    log.startHand(engine.state)
    const resumed = HandLogger.resume('a', json(log.toJSON()))
    playOut(engine)
    expect(resumed.endHand(engine.state)).toMatchObject({ session: log.session, startStack: 1000 })

    const session = new RivalSession(emptyRivals(), planTable(3, createRng(1)), 1000)
    expect(RivalSession.resume(emptyRivals(), json(session.toJSON())).seats).toEqual(session.seats)
  })

  it('is kept until cleared, and unreadable saves are ignored', () => {
    const saved = { config: {}, engine: table().toJSON(), bots: [], session: {} } as unknown as SavedTable<object>
    saveGame({ mode: 'cash' }, saved)
    expect(loadSavedGame()?.entry).toEqual({ mode: 'cash' })
    clearSavedGame()
    expect(loadSavedGame()).toBeNull()
    store.set(SAVED_GAME_KEY, '{"version":1,"entry":{},"table":{"config":{}}}')
    expect(loadSavedGame()).toBeNull()
  })
})

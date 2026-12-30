import type { GameState, HandLogEntry } from '../poker/game-state'
import { cardToString } from '../poker/card'
import { chips } from './slider'

/** The one line at the top of the table: who did what, or what is happening. */
export interface Say {
  /** Whose face goes in front. */
  who?: { id: string; name: string }
  text: string
  /** The rest of the round, in muted words. */
  sub?: string
  /** The muted words matter in Table view too: how the pots went, what to do next. */
  always?: boolean
}

const STREET: Record<string, string> = { flop: 'The flop', turn: 'The turn', river: 'The river', showdown: 'Showdown' }

/** "bets 400", for whoever did it. */
export function verb(entry: HandLogEntry, you = false): string {
  const s = you ? '' : 's'
  switch (entry.actionType) {
    case 'fold':
      return `fold${s}`
    case 'check':
      return `check${s}`
    case 'call':
      return `call${s} ${chips(entry.amount ?? 0)}`
    case 'bet':
      return `bet${s} ${chips(entry.toAmount ?? 0)}`
    case 'raise':
      return `raise${s} to ${chips(entry.toAmount ?? 0)}`
    case 'all-in':
      return `${you ? 'are' : 'is'} all in for ${chips(entry.toAmount ?? 0)}`
    default:
      return ''
  }
}

const SHORT: Record<string, string> = { fold: 'folded', check: 'checked', call: 'called', 'all-in': 'all in' }

/** One line of plain English for the screen-reader live region. `toCall` is what the player would really pay. */
export function announce(log: HandLogEntry[], myTurn: boolean, toCall: number): string {
  if (myTurn) return toCall > 0 ? `Your turn. ${chips(toCall)} to call.` : 'Your turn. You can check.'
  const last = log[log.length - 1]
  if (!last) return ''
  if (last.kind === 'result') return last.message ?? ''
  if (last.kind === 'deal') return last.cards?.length ? `${last.street}: ${last.cards.map(cardToString).join(', ')}` : last.street
  if (last.kind === 'blind') return `${last.playerName} posts the ${last.message}, ${chips(last.amount ?? 0)}`
  return last.kind === 'action' ? `${last.playerName} ${verb(last, last.playerName === 'You')}` : ''
}

/** What the others did since the bet you have to answer: "2 folded, Bea called". */
function restOfRound(entries: HandLogEntry[]): string | undefined {
  const groups = new Map<string, string[]>()
  for (const e of entries) {
    const word = SHORT[e.actionType ?? '']
    if (word) groups.set(word, [...(groups.get(word) ?? []), e.playerName ?? ''])
  }
  const parts = [...groups].map(([word, names]) =>
    names.length > 1 ? `${names.length} ${word}` : `${names[0]} ${word}`,
  )
  return parts.length ? parts.join(', ') : undefined
}

/** What the line is read from; a home game's table has these too. */
export interface SayState extends Pick<GameState, 'handLog' | 'street' | 'currentBet'> {
  config: { smallBlind: number; bigBlind: number }
}

export function sayLine({
  state,
  meId,
  myTurn,
  dealingStreet,
  paused,
  blindsUp,
}: {
  state: SayState
  meId: string | null
  myTurn: boolean
  dealingStreet: string | null
  paused: boolean
  /** The blinds rose with this hand. */
  blindsUp: boolean
}): Say {
  const street = state.handLog.filter((e) => e.street === state.street && e.kind === 'action')
  const others = street.filter((e) => e.playerId !== meId)
  const named = (e: HandLogEntry): Say => ({
    who: { id: e.playerId ?? '', name: e.playerName ?? '' },
    text: `${e.playerName} ${verb(e, e.playerName === 'You')}`.replace(/^You are/, "You're"),
  })

  if (myTurn && !paused) {
    // What you are answering: the bet that set the price, not the last fold.
    let at = -1
    others.forEach((e, i) => {
      const raises = e.actionType === 'bet' || e.actionType === 'raise' || e.actionType === 'all-in'
      if (raises && (e.toAmount ?? 0) >= state.currentBet) at = i
    })
    if (at >= 0) return { ...named(others[at]), sub: restOfRound(others.slice(at + 1)) }
    return { text: 'Your turn', sub: restOfRound(others) ?? (blindsUp ? blindsLine(state) : undefined) }
  }
  if (paused) return { text: 'Paused' }
  if (dealingStreet && STREET[dealingStreet]) return { text: STREET[dealingStreet] }
  const last = street[street.length - 1]
  if (last) return named(last)
  if (state.street !== 'preflop' && STREET[state.street]) return { text: STREET[state.street] }
  if (blindsUp) return { text: `Blinds go up to ${chips(state.config.smallBlind)} / ${chips(state.config.bigBlind)}` }
  return { text: 'New hand' }
}

const blindsLine = (state: SayState) =>
  `Blinds are up: ${chips(state.config.smallBlind)} / ${chips(state.config.bigBlind)}`

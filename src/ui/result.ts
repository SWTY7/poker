import type { Card } from '../poker/card'
import type { GameState } from '../poker/game-state'
import { combinations, compareHandValues, evaluateFiveCardHand, type HandValue } from '../poker/hand-evaluator'
import { CATEGORY_LABEL, describeHandValue } from '../poker/hand-name'
import { chips } from './slider'

/** The five cards that count, best card first, and what they make. */
export function bestFive(cards: Card[]): { cards: Card[]; value: HandValue } | null {
  if (cards.length < 5) return null
  let best: { cards: Card[]; value: HandValue } | null = null
  for (const five of combinations(cards, 5)) {
    const value = evaluateFiveCardHand(five)
    if (!best || compareHandValues(value, best.value) > 0) best = { cards: five, value }
  }
  if (!best) return null
  // Pairs and sets first, then by rank; a wheel's ace goes last.
  const order = '23456789TJQKA'
  const count = (c: Card) => best!.cards.filter((x) => x.rank === c.rank).length
  const wheel =
    best.value.category.startsWith('straight') && best.cards.some((c) => c.rank === 'A') && best.cards.some((c) => c.rank === '5')
  const rank = (c: Card) => (wheel && c.rank === 'A' ? -1 : order.indexOf(c.rank))
  return { value: best.value, cards: [...best.cards].sort((a, b) => count(b) - count(a) || rank(b) - rank(a)) }
}

/** "King-high flush" as a title and the rest: Flush, king high. */
export function splitHandName(name: string): { title: string; detail?: string } {
  const m = /^(\w+)-high (.+)$/.exec(name)
  if (!m) return { title: name }
  return { title: m[2][0].toUpperCase() + m[2].slice(1), detail: `${m[1].toLowerCase()} high` }
}

export interface ResultRow {
  id: string
  name: string
  hole: Card[]
  best: Card[]
  title: string
  detail?: string
  /** Just the kind of hand: "Two pair". */
  kind: string
  /** Chips won in contested pots. */
  won: number
  /** Chips nobody could call, handed back. */
  returned: number
}

export interface HandOutcome {
  /** "You win 2,965" */
  headline: string
  /** Who got which pot, when there was more than one. */
  pots: string[]
  /** Everyone who showed, best hand first. Empty when all the others folded. */
  rows: ResultRow[]
  /** Nobody called, so no cards were shown. */
  folded: boolean
  winnerIds: Set<string>
  /** What the winner in the headline won with. Null when no cards were shown. */
  winning: { hand: string; cards: Card[] } | null
}

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** What a result is read from; a home game's table has these too. */
export type EndState = Pick<GameState, 'handInProgress' | 'players' | 'communityCards' | 'dealerIndex'> & {
  lastResults: { potAmount: number; winnerIds: string[]; category?: string }[]
}

export function handOutcome(state: EndState, meId: string | null): HandOutcome | null {
  if (state.handInProgress || state.lastResults.length === 0) return null
  const nameOf = (id: string) => (id === meId ? 'You' : (state.players.find((p) => p.id === id)?.name ?? ''))
  const shown = state.players.filter((p) => !p.folded && p.totalContributed > 0 && p.holeCards.length === 2)
  const folded = state.lastResults.every((r) => !r.category)

  // The part of the biggest bet nobody matched sits in a pot of its own.
  const paid = state.players.map((p) => p.totalContributed).sort((a, b) => b - a)
  const unmatched = folded ? 0 : Math.max(0, (paid[0] ?? 0) - (paid[1] ?? 0))
  const pots = state.lastResults.filter((r) => r.potAmount > 0).map((r) => ({ ...r }))
  const returned = new Map<string, number>()
  const top = pots[pots.length - 1]
  if (unmatched > 0 && top && !top.category && top.winnerIds.length === 1 && top.potAmount >= unmatched) {
    returned.set(top.winnerIds[0], unmatched)
    top.potAmount -= unmatched
  }
  const contested = pots.filter((r) => r.potAmount > 0)

  const won = new Map<string, number>()
  contested.forEach((r) => {
    const share = Math.floor(r.potAmount / r.winnerIds.length)
    let odd = r.potAmount - share * r.winnerIds.length
    // Odd chips go to the first winners after the dealer, as the engine pays them.
    for (const id of fromDealer(state, r.winnerIds)) won.set(id, (won.get(id) ?? 0) + share + (odd-- > 0 ? 1 : 0))
  })

  const main = contested[0] ?? pots[0]
  const winners = [...won.entries()].sort((a, b) => b[1] - a[1])
  const mine = meId ? (won.get(meId) ?? 0) : 0
  const say = (id: string, amount: number) => `${nameOf(id)} ${nameOf(id) === 'You' ? 'win' : 'wins'} ${chips(amount)}`
  // The same winners of every pot need no list: the headline says it.
  const shared = contested.some((r) => r.winnerIds.join() !== main.winnerIds.join())
  const total = contested.reduce((sum, r) => sum + r.potAmount, 0)
  let headline: string
  if (main.winnerIds.length > 1 && !shared) {
    const names = main.winnerIds.map(nameOf).sort((a, b) => Number(b === 'You') - Number(a === 'You'))
    headline = names[0] === 'You' ? `You split ${chips(total)}` : `Split pot, ${chips(total)}`
  } else if (mine > 0) headline = say(meId!, mine)
  else headline = winners[0] ? say(winners[0][0], winners[0][1]) : ''

  const lines =
    contested.length > 1 && shared
      ? contested.map((r, i) => {
          const label = i === 0 ? 'Main pot' : contested.length > 2 ? `Side pot ${i}` : 'Side pot'
          return `${label} ${chips(r.potAmount)} to ${list(r.winnerIds.map((id) => nameOf(id).replace(/^You$/, 'you')))}`
        })
      : []
  for (const [id, amount] of returned) {
    if (won.has(id)) continue
    lines.push(`${chips(amount)} back to ${nameOf(id).replace(/^You$/, 'you')}`)
  }

  const rows: ResultRow[] = folded
    ? []
    : shown
        .map((p) => {
          const best = bestFive([...p.holeCards, ...state.communityCards])
          const name = best ? splitHandName(describeHandValue(best.value)) : { title: '' }
          return {
            id: p.id,
            name: nameOf(p.id),
            hole: p.holeCards,
            best: best?.cards ?? p.holeCards,
            title: name.title,
            detail: name.detail,
            kind: best ? CATEGORY_LABEL[best.value.category] : '',
            won: won.get(p.id) ?? 0,
            returned: returned.get(p.id) ?? 0,
            value: best?.value,
          }
        })
        .sort((a, b) => (a.value && b.value ? compareHandValues(b.value, a.value) : 0) || Number(b.id === meId) - Number(a.id === meId))
        .map(({ value: _value, ...row }) => row)

  // The headline names one winner, or everyone in a split; light the cards of the same people.
  const named = main.winnerIds.length > 1 && !shared ? main.winnerIds : [mine > 0 ? meId! : winners[0]?.[0]]
  const best = rows.filter((r) => named.includes(r.id) && r.title)
  const winning =
    best.length > 0
      ? { hand: best[0].detail ? `${best[0].title}, ${best[0].detail}` : best[0].title, cards: best.flatMap((r) => r.best) }
      : null

  return { headline, pots: lines, rows, folded, winnerIds: new Set(won.keys()), winning }
}

function fromDealer(state: EndState, ids: string[]): string[] {
  const n = state.players.length
  const seat = (id: string) => (state.players.findIndex((p) => p.id === id) - state.dealerIndex - 1 + n * 2) % n
  return [...ids].sort((a, b) => seat(a) - seat(b))
}

/**
 * The place of someone who leaves a tournament before it is over. Whoever has
 * busted keeps the place they went out in, however long they watched the others
 * play on; anyone else is last of those still in.
 */
export function placeOnLeaving(
  state: Pick<GameState, 'players' | 'eliminationOrder'> | null,
  id: string,
  fieldSize: number,
): { position: number; busted: boolean } {
  const out = state?.eliminationOrder.indexOf(id) ?? -1
  if (out >= 0) return { position: fieldSize - out, busted: true }
  return { position: state?.players.filter((p) => !p.isEliminated).length ?? fieldSize, busted: false }
}

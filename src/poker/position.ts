import type { GameState } from './game-state'

export type PositionLabel =
  | 'BTN'
  | 'SB'
  | 'BB'
  | 'UTG'
  | 'UTG+1'
  | 'UTG+2'
  | 'MP'
  | 'MP+1'
  | 'MP+2'
  | 'HJ'
  | 'CO'

/**
 * Long names for the abbreviations, for tooltips on the seat tags. The full
 * explanation of what each seat means lives in PositionLegend.tsx; this is
 * only the expansion, so a player who forgets what "CO" stands for doesn't
 * have to open anything.
 */
export const POSITION_NAMES: Record<PositionLabel, string> = {
  BTN: 'Button (dealer) — acts last after the flop',
  SB: 'Small blind — posts half a bet, acts first after the flop',
  BB: 'Big blind — posts the full bet, acts last before the flop',
  UTG: 'Under the gun — first to act before the flop',
  'UTG+1': 'One seat after under the gun',
  'UTG+2': 'Two seats after under the gun',
  MP: 'Middle position',
  'MP+1': 'Middle position, one seat later',
  'MP+2': 'Middle position, two seats later',
  HJ: 'Hijack — two seats right of the button',
  CO: 'Cutoff — one seat right of the button',
}

/**
 * Names for the seats between the big blind and the button, in the order they
 * act preflop, indexed by how many such seats there are.
 *
 * Shorter tables do not simply truncate the full-ring list: the seat next to
 * the blinds keeps its name (UTG) and the seat on the button's right keeps
 * its own (CO); it is the middle that collapses. That is why six-max reads
 * UTG / MP / CO rather than MP+1 / HJ / CO.
 */
const MIDDLE_SEATS: PositionLabel[][] = [
  [],
  ['CO'],
  ['UTG', 'CO'],
  ['UTG', 'MP', 'CO'],
  ['UTG', 'MP', 'HJ', 'CO'],
  ['UTG', 'UTG+1', 'MP', 'HJ', 'CO'],
  ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'],
  ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'HJ', 'CO'],
  ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'MP+2', 'HJ', 'CO'],
]

/**
 * The position names of an `n`-handed table, in the order the seats act
 * before the flop: the seats between the big blind and the button first,
 * then the button, then the blinds. Heads-up the button is the small blind,
 * so it is just the two blinds.
 */
export function preflopSeatOrder(n: number): PositionLabel[] {
  if (n <= 2) return ['SB', 'BB']
  const middle = MIDDLE_SEATS[n - 3] ?? MIDDLE_SEATS[MIDDLE_SEATS.length - 1]
  return [...middle, 'BTN', 'SB', 'BB']
}

/**
 * Maps each live seat to its poker position name. Heads-up has only the two
 * blinds, and the dealer is also the small blind.
 */
export function positionLabels(state: GameState): Map<string, PositionLabel> {
  const labels = new Map<string, PositionLabel>()
  const live = state.players.filter((p) => !p.isEliminated)
  if (live.length < 2 || state.dealerIndex < 0) return labels

  const button = state.players[state.dealerIndex]
  const smallBlind = state.players[state.smallBlindIndex]
  const bigBlind = state.players[state.bigBlindIndex]
  if (!button || !smallBlind || !bigBlind) return labels

  labels.set(smallBlind.id, 'SB')
  labels.set(bigBlind.id, 'BB')
  // Heads-up: the button posts the small blind, so 'BTN' would overwrite 'SB'.
  if (live.length > 2) labels.set(button.id, 'BTN')

  const n = state.players.length
  const between: string[] = []
  for (let step = 1; step <= n; step++) {
    const player = state.players[(state.bigBlindIndex + step) % n]
    if (player.id === button.id) break
    if (player.isEliminated) continue
    between.push(player.id)
  }

  const names = MIDDLE_SEATS[between.length] ?? MIDDLE_SEATS[MIDDLE_SEATS.length - 1]
  between.forEach((id, i) => {
    const name = names[i]
    if (name) labels.set(id, name)
  })

  return labels
}

/** What is marked at the table itself: the dealer and the two blinds. */
export type SeatMark = 'D' | 'SB' | 'BB'

export const MARK_NAMES: Record<SeatMark, string> = { D: 'Dealer', SB: 'Small blind', BB: 'Big blind' }

/** The marks in front of a player. Heads-up the dealer is the small blind too, so they have both. */
export function seatMarks(
  state: Pick<GameState, 'dealerIndex' | 'smallBlindIndex' | 'bigBlindIndex'> & { players: { id: string }[] },
  id: string,
): SeatMark[] {
  const at = (i: number) => state.players[i]?.id === id
  const marks: SeatMark[] = []
  if (at(state.dealerIndex)) marks.push('D')
  if (at(state.smallBlindIndex)) marks.push('SB')
  if (at(state.bigBlindIndex)) marks.push('BB')
  return marks
}

import type { ActionType } from '../poker/game-state'

/**
 * The slider's arithmetic, kept apart from the component so every legal
 * action and limit can be tested without a browser.
 *
 * The rail is a line of stops: Fold (only when there is a bet to call), the
 * plain action (Check or Call), then the raise sizes up to all-in. Moving the
 * knob never plays anything; pressing it does.
 */
export interface RailInput {
  legalActions: ActionType[]
  toCall: number
  minRaiseTo: number
  maxRaiseTo: number
  /** Chips still in front of the player. */
  stack: number
  /** Everything in the middle, this street's bets included. */
  pot: number
  /** The smallest step a bet moves by, usually half the big blind. */
  step: number
  /** False when nobody is left who could answer a raise. */
  canBeCalled?: boolean
}

export interface RailMove {
  zone: 'fold' | 'base' | 'raise'
  type: ActionType
  /** The total to send for a bet or raise. */
  amount?: number
  label: string
  /** The whole stack goes in. */
  allIn: boolean
}

export interface RailModel {
  fold: RailMove | null
  base: RailMove
  /** Raise sizes from the smallest to the largest. Empty when there is nothing to raise. */
  raises: RailMove[]
}

export const chips = (n: number) => n.toLocaleString('en-US')

/** Rounds to a step that stays readable: 5, 10, 25, 50, 100, 250 ... */
export function niceStep(amount: number, base: number): number {
  let step = Math.max(1, base)
  const factors = [2, 2.5, 2]
  for (let i = 0; amount / step > 40; i++) step = Math.round(step * factors[i % 3])
  return step
}

/**
 * Raise sizes along the rail. Small sizes sit further apart than big ones when
 * the stack is deep, because most bets are small.
 */
export function raiseStops(min: number, max: number, step: number, count = 25): number[] {
  if (max <= min) return [max]
  const bend = Math.min(3, Math.max(1, Math.log(max / Math.max(min, 1)) / Math.log(6)))
  const out = [min]
  for (let i = 1; i < count - 1; i++) {
    const raw = min + (max - min) * Math.pow(i / (count - 1), bend)
    const s = niceStep(raw, step)
    const v = Math.round(raw / s) * s
    if (v > out[out.length - 1] && v < max) out.push(v)
  }
  out.push(max)
  return out
}

export function railModel(input: RailInput): RailModel {
  const { legalActions: legal, toCall, minRaiseTo, maxRaiseTo, stack, step } = input
  const fold: RailMove | null = legal.includes('fold')
    ? { zone: 'fold', type: 'fold', label: 'Fold', allIn: false }
    : null

  const callsAll = legal.includes('call') && toCall >= stack
  const base: RailMove = legal.includes('call')
    ? { zone: 'base', type: 'call', label: `Call ${chips(Math.min(toCall, stack))}`, allIn: callsAll }
    : { zone: 'base', type: 'check', label: 'Check', allIn: false }

  const raises: RailMove[] = []
  const sizing = legal.includes('bet') ? 'bet' : legal.includes('raise') ? 'raise' : null
  const shove: RailMove = { zone: 'raise', type: 'all-in', label: `All in ${chips(stack)}`, allIn: true }
  if (input.canBeCalled !== false && !callsAll) {
    if (sizing) {
      const verb = sizing === 'bet' ? 'Bet' : 'Raise to'
      for (const amount of raiseStops(minRaiseTo, maxRaiseTo, step)) {
        if (amount >= maxRaiseTo && legal.includes('all-in')) raises.push(shove)
        else raises.push({ zone: 'raise', type: sizing, amount, label: `${verb} ${chips(amount)}`, allIn: false })
      }
    } else if (legal.includes('all-in')) {
      raises.push(shove)
    }
  }
  return { fold, base, raises }
}

/** Every stop in order, left to right. */
export function railStops(model: RailModel): RailMove[] {
  return [...(model.fold ? [model.fold] : []), model.base, ...model.raises]
}

/** The raise that a share of the pot comes to, held inside the limits. */
export function potShare(input: RailInput, share: number): number {
  const { toCall, pot, minRaiseTo, maxRaiseTo } = input
  // The raise is on top of the call, and the target counts chips already bet this street.
  const already = maxRaiseTo - input.stack
  const raw = already + toCall + (pot + toCall) * share
  return Math.min(Math.max(Math.round(raw), minRaiseTo), maxRaiseTo)
}

/** A raise to exactly `amount`, with the top of the range becoming all-in. */
export function raiseTo(input: RailInput, amount: number): RailMove | null {
  const model = railModel(input)
  if (model.raises.length === 0) return null
  const top = model.raises[model.raises.length - 1]
  const first = model.raises[0]
  if (amount >= input.maxRaiseTo || first.amount === undefined) return top
  const held = Math.max(amount, input.minRaiseTo)
  const verb = first.type === 'bet' ? 'Bet' : 'Raise to'
  return { zone: 'raise', type: first.type, amount: held, label: `${verb} ${chips(held)}`, allIn: false }
}

/** Three or four figures to print over the raise end of the rail. */
export function railMarks(model: RailModel, narrow: boolean): { at: number; label: string }[] {
  const n = model.raises.length
  if (n === 0) return []
  if (n === 1) return [{ at: 1, label: 'All in' }]
  const text = (m: RailMove) => (m.allIn ? 'All in' : chips(m.amount ?? 0))
  const picks = narrow || n < 7 ? [0, n - 1] : [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1]
  return picks.map((i) => ({ at: i / (n - 1), label: text(model.raises[i]) }))
}

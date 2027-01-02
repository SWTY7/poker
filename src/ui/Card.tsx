import type { Card as PlayingCard, Suit } from '../poker/card'
import { displayRank, isRedSuit } from '../poker/card'

/** The four suit shapes, drawn around 0,0. */
const PIP: Record<Suit, string> = {
  spades:
    'M0-50C14-26 46-8 46 18 46 38 20 46 6 28 7 40 11 47 20 52L-20 52C-11 47-7 40-6 28-20 46-46 38-46 18-46-8-14-26 0-50Z',
  hearts: 'M0 50C-10 30-48 8-48-20-48-50-10-54 0-26 10-54 48-50 48-20 48 8 10 30 0 50Z',
  diamonds: 'M0-54C10-34 24-16 40 0 24 16 10 34 0 54-10 34-24 16-40 0-24-16-10-34 0-54Z',
  clubs:
    'M0-50A23 23 0 0 1 17-11 23 23 0 1 1 6 22C7 36 11 46 21 52L-21 52C-11 46-7 36-6 22A23 23 0 1 1-17-11 23 23 0 0 1 0-50Z',
}

const RANK_WORD: Record<string, string> = { J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace' }

export function cardName(card: PlayingCard): string {
  const rank = displayRank(card.rank)
  return `${RANK_WORD[rank] ?? rank} of ${card.suit}`
}

/** One card, sized by the `--w` of whatever holds it. `index` staggers the deal. */
export function Card({
  card,
  index = 0,
  still = false,
  lit,
}: {
  card: PlayingCard
  index?: number
  still?: boolean
  /** At the end of a hand: part of the winning five, or not. */
  lit?: boolean
}) {
  const rank = displayRank(card.rank)
  return (
    <svg
      className={`card${isRedSuit(card.suit) ? ' card-red' : ''}${still ? '' : ' card-in'}${lit === undefined ? '' : lit ? ' card-lit' : ' card-unlit'}`}
      style={{ '--i': index } as React.CSSProperties}
      viewBox="0 0 250 350"
      role="img"
      aria-label={cardName(card)}
    >
      <text x={rank === '10' ? 20 : 30} y="118" letterSpacing={rank === '10' ? -12 : -2}>
        {rank}
      </text>
      <path d={PIP[card.suit]} transform="translate(160 248) scale(1.35)" />
    </svg>
  )
}

/** The place of a card that has not been dealt yet. */
export const CardSlot = () => <span className="card card-slot" aria-hidden="true" />

/** A card you may not see. */
export const CardBack = () => <span className="card card-back" role="img" aria-label="Face-down card" />

export function CardRow({
  cards,
  slots = 0,
  still,
  lit,
  label,
  className = '',
}: {
  cards: PlayingCard[]
  /** Pads with empty places up to this many. */
  slots?: number
  still?: boolean
  /** The winning cards: these stand out and the rest step back. */
  lit?: PlayingCard[]
  label?: string
  className?: string
}) {
  return (
    <span className={`cards ${className}`} role="group" aria-label={label}>
      {cards.map((c, i) => (
        <Card key={c.rank + c.suit} card={c} index={i > 2 && cards.length < 5 ? 0 : i} still={still} lit={lit?.some((l) => l.rank === c.rank && l.suit === c.suit)} />
      ))}
      {Array.from({ length: Math.max(0, slots - cards.length) }, (_, i) => (
        <CardSlot key={`slot${i}`} />
      ))}
    </span>
  )
}

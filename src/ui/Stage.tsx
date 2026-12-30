import type { ReactNode } from 'react'
import type { Card as PlayingCard } from '../poker/card'
import { CardBack, CardRow, CardSlot } from './Card'
import { Face } from './Face'
import { chips } from './rail'
import type { Say } from './say'

export type View = 'hand' | 'table'

export interface StageSeat {
  id: string
  name: string
  /** A person, so initials instead of a portrait. */
  human?: boolean
  stack: number
  /** In front of them this round. */
  bet: number
  /** What they last did, when it moved no chips: "Checks". */
  note?: string
  /** Under the name instead of the stack: "Folded", "All in", "Out". */
  status?: string
  dim: boolean
  acting: boolean
  dealer: boolean
  winner?: boolean
  cards?: PlayingCard[]
}

export interface StageHero {
  name: string
  /** Null: nothing shown. 'back': face down until revealed. */
  cards: PlayingCard[] | 'back' | null
  label: ReactNode
  bet: number
  dim: boolean
  dealer: boolean
  extras?: ReactNode
}

interface StageProps {
  view: View
  say: Say
  /** Null with real cards on a real table. */
  board: PlayingCard[] | null
  pot: ReactNode
  hero: StageHero | null
  seats: StageSeat[]
  children?: ReactNode
  /** Everyone is a person, so the line on top shows initials. */
  human?: boolean
}

/** How many seats go up the left side, across the top and down the right, on a tall screen. */
const ARCH: Record<number, [number, number, number]> = {
  1: [0, 1, 0],
  2: [0, 2, 0],
  3: [0, 3, 0],
  4: [0, 4, 0],
  5: [1, 3, 1],
  6: [1, 4, 1],
  7: [2, 3, 2],
  8: [2, 4, 2],
  9: [2, 5, 2],
}

/** The angle of each seat around the table, clockwise from your left. */
function angle(i: number, n: number): number {
  if (n === 1) return 270
  const [from, to] = n > 7 ? [152, 388] : n > 3 ? [172, 368] : [205, 335]
  return from + ((to - from) * i) / (n - 1)
}

/**
 * What you see while you play. Hand view is the picture in the mock-up: one
 * line of what just happened, the board, the pot and your cards. Table view
 * puts everyone around it. Purely presentational: the solo table and the home
 * game both fill it.
 */
export function Stage({ view, say, board, pot, hero, seats, children, human }: StageProps) {
  const heroCards = hero && (
    <div className={`hero${hero.dim ? ' hero-dim' : ''}`}>
      {hero.cards === 'back' ? (
        <span className="cards" aria-label="Your cards, face down" role="group">
          <CardBack />
          <CardBack />
        </span>
      ) : hero.cards && hero.cards.length > 0 ? (
        <CardRow cards={hero.cards} label="Your cards" />
      ) : hero.cards ? (
        <span className="cards" aria-hidden="true">
          <CardSlot />
          <CardSlot />
        </span>
      ) : null}
    </div>
  )

  const line = (
    <div className={`say${say.text.length > 17 ? ' say-long' : ''}`} key={say.text}>
      {say.who && <Face name={say.who.name} bot={!human} />}
      <span>{say.text}</span>
    </div>
  )

  const middle = (
    <>
      {board && (
        <div className="board">
          <CardRow cards={board} slots={5} label="Board" />
        </div>
      )}
      <p className="pot muted">{pot}</p>
    </>
  )

  if (view === 'hand') {
    return (
      <div className="stage stage-hand">
        <div className="stage-say">
          {line}
          <p className="say-sub muted">{say.sub}</p>
        </div>
        {middle}
        <div className="hero-line">
          {heroCards}
          {hero && (
            <div className="have">
              <span className="muted">{hero.label}</span>
              {hero.extras && <span className="have-extras">{hero.extras}</span>}
            </div>
          )}
        </div>
        {children}
      </div>
    )
  }

  const n = seats.length
  const [left, top] = ARCH[n] ?? [0, n, 0]
  return (
    <div className="stage stage-table" data-n={n} data-sides={left} data-crowd={n > 7 || undefined}>
      <div className="ring" style={{ '--cols': Math.max(top, 1) } as React.CSSProperties}>
        {seats.map((s, i) => {
          const a = (angle(i, n) * Math.PI) / 180
          const x = Math.cos(a)
          const arch =
            i < left
              ? { gridArea: `${1 + left - i} / 1`, side: 'left' }
              : i < left + top
                ? { gridArea: `1 / ${1 + i - left}`, side: 'top' }
                : { gridArea: `${2 + i - left - top} / -2`, side: 'right' }
          return (
            <div
              key={s.id}
              className={`seat${s.dim ? ' seat-dim' : ''}${s.acting ? ' seat-acting' : ''}${s.winner ? ' seat-winner' : ''}`}
              data-bet={Math.abs(x) < 0.25 ? 'below' : x < 0 ? 'right' : 'left'}
              data-side={arch.side}
              style={
                {
                  '--x': `${50 + 50 * x}%`,
                  '--y': `${50 + 50 * Math.sin(a)}%`,
                  '--arch': arch.gridArea,
                } as React.CSSProperties
              }
            >
              <span className="seat-face">
                <Face name={s.name} bot={!s.human} />
                {s.dealer && (
                  <span className="dealer" role="img" aria-label="Dealer" title="Dealer">
                    D
                  </span>
                )}
                {s.bet > 0 ? (
                  <span className="seat-bet" aria-label={`Bet ${chips(s.bet)}`}>
                    {chips(s.bet)}
                  </span>
                ) : s.note ? (
                  <span className="seat-bet seat-note">{s.note}</span>
                ) : null}
                {s.cards && s.cards.length > 0 && (
                  <span className="seat-cards">
                    <CardRow cards={s.cards} label={`${s.name}'s cards`} />
                  </span>
                )}
              </span>
              <span className="seat-name">{s.name}</span>
              <span className="seat-stack muted">{s.status ?? chips(s.stack)}</span>
            </div>
          )
        })}
        <div className="ring-middle">
          <p className={`ring-say${say.who ? ' ring-say-action' : ''}`}>{say.text}</p>
          {middle}
        </div>
      </div>
      {hero && (
        <div className="ring-hero">
          {heroCards}
          <div className="have">
            <strong>
              {hero.name}
              {hero.dealer && (
                <span className="dealer" role="img" aria-label="Dealer" title="Dealer">
                  D
                </span>
              )}
            </strong>
            <span className="muted">{hero.label}</span>
            {hero.bet > 0 && <span className="have-bet">{chips(hero.bet)}</span>}
            {hero.extras && <span className="have-extras">{hero.extras}</span>}
          </div>
        </div>
      )}
      {children}
    </div>
  )
}

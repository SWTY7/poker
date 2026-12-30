import type { Card as PlayingCard } from '../poker/card'
import { displayRank, isRedSuit, suitSymbol } from '../poker/card'
import { CardRow, cardName } from './Card'
import { Face } from './Face'
import { chips } from './slider'
import type { HandOutcome } from './result'

/** A card in running text: K♠. */
export function CardWord({ card }: { card: PlayingCard }) {
  return (
    <span className={`card-word${isRedSuit(card.suit) ? ' card-word-red' : ''}`} role="img" aria-label={cardName(card)}>
      {displayRank(card.rank)}
      {suitSymbol(card.suit)}
    </span>
  )
}

/**
 * The end of a hand: one big line, the board, then everyone who showed with
 * the five cards that counted. The board stays on screen, so nothing about the
 * result has to be taken on trust.
 */
export function HandEnd({
  outcome,
  board,
  people,
  mine = [],
}: {
  outcome: HandOutcome
  board: PlayingCard[]
  /** Names that belong to people, who have no portrait. */
  people: Set<string>
  /** Your own cards, shown when nobody had to show theirs. */
  mine?: PlayingCard[]
}) {
  return (
    <div className="end">
      <div className="end-top">
        <div>
          <h1 className={outcome.headline.length > 15 ? 'end-long' : undefined}>{outcome.headline}</h1>
          {outcome.folded && <p className="muted end-how">Everyone else folded</p>}
          {outcome.pots.map((line) => (
            <p key={line} className="muted end-how">
              {line}
            </p>
          ))}
        </div>
        {board.length > 0 && (
          <div className="end-board">
            <CardRow cards={board} label="Board" still />
          </div>
        )}
      </div>
      {outcome.rows.length > 0 && (
        <ol className="end-rows">
          {outcome.rows.map((r) => (
            <li key={r.id} className={r.won > 0 ? 'end-won' : 'end-lost'}>
              <Face name={r.name} bot={!people.has(r.id)} me={r.name === 'You'} />
              <span className="end-name">
                <strong>{r.title}</strong>
                <span className="muted">
                  {r.name}
                  {r.detail && `, ${r.detail}`}
                  {outcome.rows.length > 1 && r.won > 0 && outcome.pots.length > 0 && `, won ${chips(r.won)}`}
                </span>
                <span className="muted">
                  Held <CardWord card={r.hole[0]} /> <CardWord card={r.hole[1]} />
                </span>
              </span>
              <CardRow cards={r.best} label={`${r.name}: best five cards`} still />
            </li>
          ))}
        </ol>
      )}
      {outcome.rows.length === 0 && mine.length > 0 && (
        <div className="end-mine">
          <span className="muted">You held</span>
          <CardRow cards={mine} label="Your cards" still />
        </div>
      )}
    </div>
  )
}

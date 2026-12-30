import type { Standing } from '../game/tournament'
import { placesPaid, prizeForPosition, prizesForField } from '../game/tournament'
import { ordinal } from '../utils/format'
import { Face } from './Face'
import { money, Page, signed } from './parts'
import { Split } from './Split'

export interface TournamentOutcome {
  /** Full standings when the tournament ran to completion, or just the human's own row if they quit early. */
  standings: Standing[]
  names: Record<string, string>
  humanId: string
  fieldSize: number
  prizePool: number
  buyIn: number
  /** The World Tour city, for the headline and the picture. */
  city?: string
  cityId?: string
  /** True if the human left before the tournament actually finished. */
  forfeited: boolean
  /** True if they had run out of chips by then. */
  busted?: boolean
}

interface TournamentResultsProps {
  outcome: TournamentOutcome
  onDone: () => void
}

/** Where you finished and what it paid, and then everyone else. */
export function TournamentResults({ outcome, onDone }: TournamentResultsProps) {
  const { standings, names, humanId, fieldSize, prizePool, buyIn, city, cityId, forfeited, busted } = outcome
  const position = standings.find((s) => s.playerId === humanId)?.position ?? fieldSize
  const prize = prizeForPosition(prizePool, fieldSize, position)
  const payLine = prizesForField(prizePool, fieldSize)
    .map((p, i) => `${ordinal(i + 1)} ${money(p)}`)
    .join(', ')

  return (
    <Split city={cityId}>
      <Page
        title={
          <>
            <span className="results-place">{position === 1 && !forfeited ? 'You won' : ordinal(position)}</span>
            {city && <span className="results-city"> {city}</span>}
          </>
        }
        className="results"
        action={
          <button type="button" className="btn-go" onClick={onDone}>
            Back to the World Tour
          </button>
        }
      >
        <p className={`results-net num ${prize - buyIn > 0 ? 'results-up' : ''}`}>{signed(prize - buyIn)}</p>
        <p className="muted num">
          {prize > 0 ? `${money(prize)} prize, ${money(buyIn)} buy-in` : `${money(buyIn)} buy-in, no prize`}
        </p>
        {forfeited ? (
          <p className="muted results-note">
            {busted
              ? 'You ran out of chips and left the others to play on.'
              : `You left with ${position - 1} other ${position === 2 ? 'player' : 'players'} still in, so nobody else’s place is known.`}
          </p>
        ) : (
          <ol className="results-list">
            {[...standings]
              .sort((a, b) => a.position - b.position)
              .map((s) => {
                const paid = prizeForPosition(prizePool, fieldSize, s.position)
                const me = s.playerId === humanId
                const name = names[s.playerId] ?? s.playerId
                return (
                  <li key={s.playerId} className="row">
                    <span className="results-at num">{s.position}</span>
                    <Face name={name} bot={!me} me={me} />
                    <span className="row-main">{me ? 'You' : name}</span>
                    {paid > 0 && <span className="row-end num">{money(paid)}</span>}
                  </li>
                )
              })}
          </ol>
        )}
        <p className="muted results-note num">
          Top {placesPaid(fieldSize)} paid: {payLine}
        </p>
      </Page>
    </Split>
  )
}

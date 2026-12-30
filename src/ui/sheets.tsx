import { useMemo } from 'react'
import type { HandLogEntry, Street } from '../poker/game-state'
import type { HandOdds } from '../poker/equity'
import type { PositionLabel } from '../poker/position'
import type { HandRecord } from '../review/log'
import type { ReadLine } from '../review/table-read'
import { CATEGORY_LABEL, CATEGORY_ORDER } from '../poker/hand-name'
import { parseCardCode, reviewHand, type Verdict } from '../review/hand-review'
import { PRO } from '../ai/psychology/profile'
import { ordinal } from '../utils/format'
import { CardRow } from './Card'
import { CardWord } from './HandEnd'
import { chips } from './slider'
import { Sheet } from './Sheet'
import { asChips, money, signed, signedChips } from './parts'
import { verb } from './say'

interface SheetFrame {
  onClose: () => void
  onBack?: () => void
}

const STREET_TITLE: Record<Street, string> = {
  preflop: 'Before the flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
}

function describe(entry: HandLogEntry): string {
  if (entry.kind === 'blind') return `${entry.playerName === 'You' ? 'post' : 'posts'} the ${entry.message}, ${chips(entry.amount ?? 0)}`
  if (entry.kind === 'ante') return `${entry.playerName === 'You' ? 'ante' : 'antes'} ${chips(entry.amount ?? 0)}`
  if (entry.kind === 'action') return verb(entry, entry.playerName === 'You')
  return entry.message ?? ''
}

/** Everything that happened this hand, street by street. */
export function HistorySheet({ log, activeId, ...frame }: { log: HandLogEntry[]; activeId: string | null } & SheetFrame) {
  // A heading reports the pot as that street left it, so the figures grow downwards.
  const potBy = new Map<Street, number>()
  for (const e of log) potBy.set(e.street, e.potAfter)
  const streets = [...potBy.keys()]
  return (
    <Sheet title="This hand" {...frame}>
      {log.length === 0 && <p className="muted">Nothing has happened yet.</p>}
      {streets.map((street) => (
        <section key={street} className="log">
          <h3>
            <span>{STREET_TITLE[street]}</span>
            {street !== 'showdown' && <span className="muted">Pot {chips(potBy.get(street) ?? 0)}</span>}
          </h3>
          <ul>
            {log
              .filter((e) => e.street === street)
              .map((e) => (
                <li key={e.seq} className={activeId && e.playerId === activeId ? 'log-me' : undefined}>
                  {e.kind === 'deal' || e.kind === 'reveal' ? (
                    <>
                      <span>{e.kind === 'reveal' ? `${e.playerName} ${e.playerName === 'You' ? 'show' : 'shows'}` : 'Dealt'}</span>
                      <span>
                        {e.cards?.map((c) => (
                          <CardWord key={c.rank + c.suit} card={c} />
                        ))}
                      </span>
                    </>
                  ) : e.kind === 'result' ? (
                    <strong>{e.message}</strong>
                  ) : (
                    <span>
                      {e.playerName} {describe(e)}
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </Sheet>
  )
}

const VERDICT: Record<Verdict, string> = {
  book: 'Book play',
  mixed: 'In the mix',
  off: 'Off the book',
  none: 'No solve here',
}

/** The hand just played, decision by decision, next to the solved strategy. */
export function ReviewSheet({ hand, ...frame }: { hand: HandRecord } & SheetFrame) {
  const review = useMemo(() => reviewHand(hand), [hand])
  const bb = hand.bigBlind
  return (
    <Sheet title="Hand review" {...frame}>
      <div className="review-hand">
        <CardRow cards={hand.cards.map(parseCardCode)} label="Your cards" still />
        <div>
          <strong className={hand.net >= 0 ? 'up' : undefined}>{signedChips(hand.net)}</strong>
          <span className="muted">
            {bb > 0 && `${Math.abs(hand.net / bb).toFixed(1)} big blinds ${hand.net >= 0 ? 'won' : 'lost'}`}
          </span>
          <span className="muted">
            {hand.position ?? 'Seat'}, {hand.players} players
          </span>
        </div>
      </div>
      {review.decisions.length === 0 && <p className="muted">You had no decision to make this hand.</p>}
      <ol>
        {review.decisions.map((d, i) => (
          <li key={i} className="review-step">
            <h3>
              <span>{STREET_TITLE[d.street as Street] ?? d.street}</span>
              <span className={`verdict verdict-${d.verdict}`}>{VERDICT[d.verdict]}</span>
            </h3>
            {d.board.length > 0 && (
              <p className="review-board">
                {d.board.map((code) => (
                  <CardWord key={code} card={parseCardCode(code)} />
                ))}
              </p>
            )}
            <p className="muted">
              {d.spot}. Pot {chips(d.pot)}
              {d.toCall > 0 && `, ${chips(d.toCall)} to call`}.
            </p>
            <dl className="facts">
              <dt>You</dt>
              <dd>{asChips(d.youSaid)}</dd>
              <dt>Book</dt>
              <dd>{d.bookSaid ? asChips(d.bookSaid) : 'No solve covers this spot'}</dd>
              {d.proSaid && (
                <>
                  <dt>{PRO.name}</dt>
                  <dd>
                    {asChips(d.proSaid)}
                    {d.proAgrees && <span className="muted">, same as you</span>}
                  </dd>
                </>
              )}
              <dt>Equity</dt>
              <dd>
                {d.equity === null ? 'Unknown' : `${Math.round(d.equity * 100)}%`}{' '}
                <span className="muted">
                  against {d.opponents} random hand{d.opponents === 1 ? '' : 's'}
                </span>
              </dd>
            </dl>
          </li>
        ))}
      </ol>
      <p className="muted note">
        Book is the solved strategy’s mix, for heads-up play at a trained depth and for play before the flop. {PRO.name}{' '}
        is the table’s professional, asked the same question with only what a player in your seat could see. Equity
        is against random hands, so it flatters a hand facing a big bet.
      </p>
    </Sheet>
  )
}

/** What you hold, what the call costs, and what the hand could still become. */
export function YourHandSheet({
  madeHand,
  position,
  potOdds,
  odds,
  ...frame
}: {
  madeHand: string | null
  position?: string
  /** Share of the final pot the call pays for, or null with nothing to call. */
  potOdds: number | null
  odds: HandOdds | null
} & SheetFrame) {
  const rows = odds ? CATEGORY_ORDER.filter((c) => (odds.byCategory[c] ?? 0) > 0).reverse() : []
  return (
    <Sheet title="Your hand" {...frame}>
      <dl className="facts">
        <dt>You have</dt>
        <dd>{madeHand ?? 'Two cards, no board yet'}</dd>
        {position && (
          <>
            <dt>Position</dt>
            <dd>{position}</dd>
          </>
        )}
        {potOdds !== null && (
          <>
            <dt>Pot odds</dt>
            <dd>
              {Math.round(potOdds * 100)}% <span className="muted">calling pays if you win more often than this</span>
            </dd>
          </>
        )}
      </dl>
      {odds && (
        <section className="chances">
          <h3>Where it can end up</h3>
          <ul>
            {rows.map((c) => {
              const p = odds.byCategory[c] ?? 0
              return (
                <li key={c}>
                  <span>{CATEGORY_LABEL[c]}</span>
                  <span className="bar">
                    <i style={{ width: `${Math.max(p * 100, 1.5)}%` }} />
                  </span>
                  <span className="num">{(p * 100).toFixed(p < 0.01 ? 1 : 0)}%</span>
                </li>
              )
            })}
          </ul>
          <p className="muted note">
            {odds.sampleSize === 1
              ? 'The board is complete, so this hand is final.'
              : `Counted over all ${chips(odds.sampleSize)} ways the board can finish.`}{' '}
            The others’ cards are not part of this, so it is not your chance of winning the pot.
          </p>
        </section>
      )}
    </Sheet>
  )
}

/** Read in acting order after the flop: the worst seat first, the best last. */
const SEATS: { label: PositionLabel; name: string; text: string }[] = [
  { label: 'SB', name: 'Small blind', text: 'Posts half a bet before the cards. Acts first on every street after the flop, the worst seat to be in.' },
  { label: 'BB', name: 'Big blind', text: 'Posts the full bet before the cards. Has the last word before the flop, so it may check for free.' },
  { label: 'UTG', name: 'Under the gun', text: 'First to act before the flop, with everyone still to speak. Needs the strongest hands.' },
  { label: 'MP', name: 'Middle position', text: 'Past the early seats, with players still to act behind it.' },
  { label: 'HJ', name: 'Hijack', text: 'Two seats before the button, late enough to open many hands.' },
  { label: 'CO', name: 'Cutoff', text: 'One seat before the button, and second best. It takes over when the button folds.' },
  { label: 'BTN', name: 'Button', text: 'The dealer. Acts last on the flop, turn and river: the best seat at the table.' },
]

export function PositionsSheet({ at, ...frame }: { at: Map<string, string> } & SheetFrame) {
  return (
    <Sheet title="Positions" {...frame}>
      <p className="muted">
        Where you sit decides when you act. Later is better: you already know what the others did. The button moves one
        seat every hand.
      </p>
      <ul className="positions">
        {SEATS.map((s) => (
          <li key={s.label}>
            <strong>
              {s.name} <span className="muted">{s.label}</span>
              {at.get(s.label) === 'You' ? <em>You</em> : <span className="muted"> · {at.get(s.label) ?? 'not at this table'}</span>}
            </strong>
            <span className="muted">{s.text}</span>
          </li>
        ))}
      </ul>
      <p className="muted note">
        Bigger tables add UTG+1, UTG+2 and MP+1, each one seat later than the plain version. With two players the dealer
        posts the small blind, acts first before the flop and last after it.
      </p>
    </Sheet>
  )
}

export function LeaveSheet({
  handsPlayed,
  net,
  stack,
  startingStack,
  handInProgress,
  onConfirm,
  tournament,
  practice = false,
  read,
  ...frame
}: {
  handsPlayed: number
  /** Won or lost by the one human; null in pass-and-play, where one figure means little. */
  net: number | null
  stack: number
  startingStack: number
  /** Leaving now gives up whatever is already in the pot. */
  handInProgress: boolean
  onConfirm: () => void
  tournament?: { place: number; fieldSize: number; out: boolean }
  practice?: boolean
  read?: ReadLine[]
} & SheetFrame) {
  return (
    <Sheet
      title={tournament ? (tournament.out ? 'Leave the tournament?' : 'Quit the tournament?') : practice ? 'Leave the table?' : 'Cash out?'}
      {...frame}
      onBack={undefined}
      closeLabel={tournament?.out ? 'Keep watching' : 'Keep playing'}
      actions={
        <button type="button" className={!tournament?.out && (tournament || handInProgress) ? 'btn btn-danger' : 'btn-go'} onClick={onConfirm}>
          {tournament?.out ? 'See result' : tournament ? 'Quit tournament' : 'Leave table'}
        </button>
      }
    >
      {tournament?.out && (
        <p>
          You went out {ordinal(tournament.place)} of {tournament.fieldSize}.
        </p>
      )}
      {tournament && !tournament.out && (
        <p>
          You finish {ordinal(tournament.place)} of {tournament.fieldSize}. Tournament chips are not cash, so
          only your place counts, and the others’ places are never played out.
        </p>
      )}
      {handInProgress && !tournament?.out && <p>A hand is still going. What you already put in the pot stays there.</p>}
      <dl className="facts">
        <dt>Hands played</dt>
        <dd>{handsPlayed}</dd>
        {!tournament && (
          <>
            <dt>{practice ? 'Started with' : 'Bought in for'}</dt>
            <dd>{practice ? chips(startingStack) : money(startingStack)}</dd>
            <dt>Leaving with</dt>
            <dd>{practice ? chips(stack) : money(stack)}</dd>
            {net !== null && (
              <>
                <dt>Result</dt>
                <dd className={net > 0 ? 'up' : undefined}>{practice ? signedChips(net) : signed(net)}</dd>
              </>
            )}
          </>
        )}
      </dl>
      {read && read.length > 0 && (
        <details className="log more">
          <summary>What the table thinks of you</summary>
          <ul>
            {read.map((line) => (
              <li key={line.text}>
                <span>
                  {line.text} <span className="muted">({Math.round(line.sample)} seen)</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Sheet>
  )
}

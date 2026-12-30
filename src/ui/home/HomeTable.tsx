import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { TableView } from '../../home/room'
import type { RoomStatus } from '../../home/socket'
import {
  betweenHands,
  canStartHand,
  currentBlinds,
  levelEndsAt,
  options,
  potTotal,
  type Command,
  type HomeConfig,
} from '../../home/table'
import { risingBlinds } from '../../game/blinds'
import { readEnum, writeString } from '../../utils/storage'
import { Face } from '../Face'
import { HandEnd } from '../HandEnd'
import { ChevronDown, Choice, LinkRow } from '../parts'
import { chips } from '../slider'
import { Rail } from '../Rail'
import { handOutcome } from '../result'
import { announce, sayLine } from '../say'
import { Sheet } from '../Sheet'
import { Stage, type StageSeat, type View } from '../Stage'
import { lastActionThisStreet } from '../street-action'
import { Stakes } from './HomeEntry'

interface HomeTableProps {
  view: TableView | null
  status: RoomStatus
  detail: string | null
  error: string | null
  onClearError: () => void
  /** This phone's own seat, if it has one. */
  myId: string | null
  /** The host's device: the game's flow (dealing, and with real cards the streets and showdown). */
  isHost: boolean
  code: string | null
  send: (command: Command) => void
  onLeave: () => void
  /** The nearby host's way to let another phone in. */
  invite?: ReactNode
  /** Told when that opens, so the first code can be made. */
  onInviteOpen?: () => void
  /** Nearby host only: closes the table for everyone. */
  onEnd?: () => void
  /** A line this phone should know about, such as "keep the screen on". */
  notice?: string | null
}

const VIEWS = [
  { id: 'hand', name: 'Hand' },
  { id: 'table', name: 'Table' },
] as const
const NEXT_DEAL: Record<string, string> = {
  preflop: 'Deal the flop',
  flop: 'Deal the turn',
  turn: 'Deal the river',
  river: 'Show the cards',
}

type Open = null | 'menu' | 'players' | 'stakes' | 'invite' | 'leave' | 'end'

/** 12:04 */
function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * Time left in the blind level, by the server's clock (each view carries it),
 * not this phone's, so every phone shows the same countdown. Null without one.
 */
function useLevelClock(view: TableView | null): number | null {
  const endsAt = view ? levelEndsAt(view) : null
  const now = view?.now ?? 0
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (endsAt === null) return
    const skew = now - Date.now()
    const update = () => setLeft(endsAt - (Date.now() + skew))
    const first = window.setTimeout(update, 0)
    const timer = window.setInterval(update, 1000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [endsAt, now])
  return endsAt === null ? null : left
}

function blindsText(b: { smallBlind: number; bigBlind: number; ante: number }): string {
  return `${chips(b.smallBlind)} / ${chips(b.bigBlind)}${b.ante > 0 ? `, ante ${chips(b.ante)}` : ''}`
}

/**
 * The home game table, the same on every phone. The player to act gets the
 * slider. The host's phone also deals, turns the streets and pays out the
 * showdown. Nobody, the host included, can act for anyone else's seat.
 */
export function HomeTable(props: HomeTableProps) {
  const { view, status, detail, error, onClearError, myId, isHost, code, send, onLeave } = props
  const [look, setLook] = useState<View>(() => readEnum('poker.view', ['hand', 'table'] as const, 'hand'))
  const [open, setOpen] = useState<Open>(null)
  const [picked, setPicked] = useState<{ hand: number; pots: string[][] } | null>(null)
  const left = useLevelClock(view)

  const place = code ? `Room ${code}` : 'Nearby'
  const between = view ? betweenHands(view) : false
  const over = view?.phase === 'hand-over'
  const outcome = useMemo(
    () =>
      view && over
        ? handOutcome(
            {
              handInProgress: false,
              players: view.players,
              communityCards: view.cards === 'online' ? view.board : [],
              dealerIndex: view.dealerIndex,
              lastResults: view.lastResults,
            },
            myId,
          )
        : null,
    [view, over, myId],
  )

  const me = view?.players.find((p) => p.id === myId)
  const actor = view?.phase === 'betting' ? view.players[view.currentPlayerIndex] : undefined
  const mine = view && actor && actor.id === myId ? options(view, actor.id) : null
  const busted = me !== undefined && between && (me.isEliminated || me.stack === 0)
  const people = useMemo(() => new Set(view?.players.map((p) => p.id)), [view])

  const openInvite = () => {
    props.onInviteOpen?.()
    setOpen('invite')
  }

  // The pots the host is paying out; a pot only one player can win needs no picking.
  const picks =
    picked && view && picked.hand === view.handNumber && picked.pots.length === view.pots.length
      ? picked.pots
      : (view?.pots.map((pot) => (pot.eligiblePlayerIds.length === 1 ? [...pot.eligiblePlayerIds] : [])) ?? [])
  const nameOf = (id: string) => view?.players.find((p) => p.id === id)?.name ?? id

  // Taking back the last step is offered in every phase, also on your own turn.
  const takeBack = !view?.canUndo ? null : view.canUndo === 'dealer' || (isHost && view.phase === 'street-done') ? 'Undo' : 'Take it back'
  const undo = takeBack && (
    <button type="button" className="btn" onClick={() => send({ type: 'undo' })}>
      {takeBack}
    </button>
  )

  let main: ReactNode
  let foot: ReactNode
  if (!view) {
    main = (
      <div className="room-wait">
        <h1>{status === 'open' ? 'Finding your seat' : status === 'closed' ? 'The table is closed' : 'Connecting'}</h1>
        <p className="muted">{detail ?? (code ? `Room ${code}` : 'Nearby table')}</p>
      </div>
    )
  } else if (view.phase === 'lobby') {
    main = <Gathering view={view} code={code} isHost={isHost} myId={myId} onInvite={props.invite ? openInvite : undefined} onOrder={() => setOpen('players')} />
    foot = isHost ? (
      <div className="foot-wait">
        <button type="button" className="btn-go btn-big" disabled={!canStartHand(view)} onClick={() => send({ type: 'startHand' })}>
          {canStartHand(view) ? 'Deal the first hand' : 'Waiting for players'}
        </button>
      </div>
    ) : (
      <div className="foot-wait">
        <p className="muted">The host deals the first hand</p>
      </div>
    )
  } else if (isHost && view.phase === 'showdown') {
    const ready = picks.length > 0 && picks.every((ids) => ids.length > 0)
    main = (
      <div className="award">
        <h1>Who won?</h1>
        <p className="muted">Turn the cards over, then pick the winner. Pick two or more to split.</p>
        {view.pots.map((pot, i) => (
          <section key={i}>
            <h2 className="num">
              {view.pots.length === 1 ? 'Pot' : i === 0 ? 'Main pot' : view.pots.length > 2 ? `Side pot ${i}` : 'Side pot'}{' '}
              {chips(pot.amount)}
            </h2>
            <div className="award-who">
              {pot.eligiblePlayerIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="award-one"
                  aria-pressed={picks[i]?.includes(id) ?? false}
                  onClick={() =>
                    setPicked({
                      hand: view.handNumber,
                      pots: picks.map((ids, at) => (at !== i ? ids : ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])),
                    })
                  }
                >
                  <Face name={nameOf(id)} bot={false} />
                  {nameOf(id)}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    )
    foot = (
      <div className="foot-wait">
        {undo}
        <button type="button" className="btn-go btn-big" disabled={!ready} onClick={() => send({ type: 'award', winnersByPot: picks })}>
          Pay out
        </button>
      </div>
    )
  } else {
    const online = view.cards === 'online'
    const heroAt = view.players.findIndex((p) => p.id === myId)
    const around = heroAt < 0 ? view.players : [...view.players.slice(heroAt + 1), ...view.players.slice(0, heroAt)]
    const seats: StageSeat[] = around.map((p) => {
      const did = over ? undefined : lastActionThisStreet(view.handLog, p, view.street, view.currentBet)
      const away = !view.connected.includes(p.id)
      return {
        id: p.id,
        name: p.name,
        human: true,
        stack: p.stack,
        bet: over ? 0 : p.betThisStreet,
        note: did === 'Check' ? 'Checks' : undefined,
        status: p.isEliminated
          ? 'Out'
          : p.folded && !over
            ? 'Folded'
            : p.isAllIn && !over
              ? 'All in'
              : away
                ? 'Offline'
                : undefined,
        dim: (p.folded && !over) || p.isEliminated || (over && !outcome?.winnerIds.has(p.id)),
        acting: p.id === actor?.id,
        dealer: view.players[view.dealerIndex]?.id === p.id,
        winner: outcome?.winnerIds.has(p.id),
        cards: view.revealed.includes(p.id) && p.holeCards.length === 2 ? p.holeCards : undefined,
      }
    })
    const line =
      view.phase === 'street-done' && !online
        ? { text: NEXT_DEAL[view.street].replace('Deal the', 'Time for the').replace('Show the cards', 'Showdown') }
        : view.phase === 'showdown'
          ? { text: 'Showdown', sub: 'The host picks the winner', always: true }
          : outcome
            ? { text: outcome.headline, sub: outcome.pots.join('. '), always: true }
            : sayLine({
                state: { ...view, config: currentBlinds(view) },
                meId: myId,
                myTurn: mine !== null,
                dealingStreet: null,
                paused: false,
                blindsUp: false,
              })
    main =
      look === 'hand' && outcome && outcome.rows.length > 0 ? (
        <HandEnd outcome={outcome} board={view.board} people={people} />
      ) : (
        <Stage
          view={look}
          say={line}
          human
          board={online ? view.board : null}
          pot={`Pot ${chips(over ? view.lastResults.reduce((s, r) => s + r.potAmount, 0) : potTotal(view))}`}
          seats={seats}
          hero={
            me
              ? {
                  name: 'You',
                  cards: online ? (me.holeCards.length === 2 ? me.holeCards : null) : null,
                  label: me.isEliminated ? (look === 'hand' ? 'You’re out' : 'Out') : me.isAllIn && !over ? 'All in' : `${look === 'hand' ? 'You have ' : ''}${chips(me.stack)}`,
                  bet: over ? 0 : me.betThisStreet,
                  dim: me.folded && !over,
                  dealer: view.players[view.dealerIndex]?.id === me.id,
                  extras: mine && takeBack && (
                    <button type="button" className="pill" onClick={() => send({ type: 'undo' })}>
                      {takeBack}
                    </button>
                  ),
                }
              : null
          }
        />
      )

    if (mine && me) {
      foot = (
        <Rail
          key={`${view.handNumber}:${view.actionHistory.length}`}
          legalActions={mine.actions}
          toCall={mine.toCall}
          minRaiseTo={mine.minTo}
          maxRaiseTo={mine.maxTo}
          stack={me.stack}
          pot={potTotal(view)}
          step={Math.max(1, Math.round(currentBlinds(view).bigBlind / 2))}
          unit={currentBlinds(view).bigBlind}
          canBeCalled={view.players.some((p) => p.id !== me.id && !p.folded && !p.isAllIn && !p.isEliminated)}
          onAction={(action, amount) => send({ type: 'act', playerId: me.id, action, amount })}
        />
      )
    } else {
      const wait = actor
        ? `Waiting for ${actor.name}`
        : between
          ? 'The host deals the next hand'
          : view.phase === 'street-done'
            ? 'The host turns the next card'
            : null
      foot = (
        <div className="foot-wait">
          {isHost && view.phase === 'street-done' ? (
            <>
              {undo}
              <button type="button" className="btn-go btn-big" onClick={() => send({ type: 'advanceStreet' })}>
                {NEXT_DEAL[view.street]}
              </button>
            </>
          ) : isHost && between ? (
            <>
              {undo}
              {busted && <Rebuy view={view} id={me.id} send={send} />}
              <button type="button" className="btn-go btn-big" disabled={!canStartHand(view)} onClick={() => send({ type: 'startHand' })}>
                {canStartHand(view) ? 'Next hand' : 'Needs two with chips'}
              </button>
            </>
          ) : (
            <>
              {wait && <p className="muted">{wait}</p>}
              {busted && <Rebuy view={view} id={me.id} send={send} go />}
              {undo}
            </>
          )}
        </div>
      )
    }
  }

  const next = view?.clock ? risingBlinds(view.config, view.clock.level + 1) : null
  const link = code ? `${location.origin}${location.pathname}?room=${code}` : null

  return (
    <div className="table room" data-view={look} data-end={look === 'hand' && outcome && outcome.rows.length > 0 ? '' : undefined}>
      <header className="table-top">
        <button type="button" className="place" aria-haspopup="dialog" onClick={() => setOpen('menu')}>
          {place}
          <ChevronDown />
        </button>
        {view && view.phase !== 'lobby' && (
          <Choice
            label="View"
            value={look}
            options={VIEWS}
            onChange={(to) => {
              setLook(to)
              writeString('poker.view', to)
            }}
          />
        )}
      </header>

      <main className="table-main">
        {(error || (view && status !== 'open')) && (
          <div className="room-notes" role="status">
            {view && status !== 'open' && <p>{status === 'closed' ? 'The table is closed' : (detail ?? 'Reconnecting…')}</p>}
            {error && (
              <p>
                {error}
                <button type="button" className="pill" onClick={onClearError}>
                  OK
                </button>
              </p>
            )}
          </div>
        )}
        {main}
      </main>
      <footer className={`table-foot${over ? ' table-foot-end' : ''}`}>{foot}</footer>

      {view && (
        <div className="sr-only" role="status" aria-live="polite">
          {announce(view.handLog, mine !== null, Math.min(mine?.toCall ?? 0, me?.stack ?? 0))}
        </div>
      )}

      {open === 'menu' && (
        <Sheet
          title={place}
          onClose={() => setOpen(null)}
          actions={
            <>
              <button type="button" className="btn" onClick={() => setOpen('leave')}>
                Leave table
              </button>
              {props.onEnd && (
                <button type="button" className="btn" onClick={() => setOpen('end')}>
                  End the game
                </button>
              )}
            </>
          }
        >
          {props.notice && <p className="muted">{props.notice}</p>}
          <dl className="facts">
            <dt>Connection</dt>
            <dd>{status === 'open' ? 'Connected' : status === 'closed' ? 'Closed' : (detail ?? 'Connecting…')}</dd>
            {view && (
              <>
                <dt>Blinds</dt>
                <dd>{blindsText(currentBlinds(view))}</dd>
                {!!view.config.levelMinutes && (
                  <>
                    <dt>Next level</dt>
                    <dd>
                      {!view.clock || !next || left === null
                        ? `Every ${view.config.levelMinutes} minutes, from the first deal`
                        : left > 0
                          ? `${chips(next.smallBlind)} / ${chips(next.bigBlind)} in ${clock(left)}`
                          : `${chips(next.smallBlind)} / ${chips(next.bigBlind)} from the next hand`}
                    </dd>
                  </>
                )}
                <dt>Cards</dt>
                <dd>{view.cards === 'online' ? 'On screen' : 'Real'}</dd>
              </>
            )}
          </dl>
          {takeBack && (
            <LinkRow
              label={takeBack}
              note="The last step"
              onClick={() => {
                send({ type: 'undo' })
                setOpen(null)
              }}
            />
          )}
          {link && <ShareRow link={link} code={code!} />}
          {props.invite && <LinkRow label="Add a player" onClick={openInvite} />}
          {view && <LinkRow label="Players" end={view.players.length} onClick={() => setOpen('players')} />}
          {view && isHost && (
            <LinkRow label="Change the stakes" note={between ? undefined : 'Between hands'} disabled={!between} onClick={() => setOpen('stakes')} />
          )}
        </Sheet>
      )}
      {open === 'players' && view && (
        <Sheet title="Players" onClose={() => setOpen(null)} onBack={() => setOpen('menu')}>
          {isHost && <p className="muted">{between ? 'Put them in the order they sit.' : 'You can move or remove players between hands.'}</p>}
          <Players view={view} myId={myId} editing={isHost && between} send={send} />
        </Sheet>
      )}
      {open === 'stakes' && view && (
        <StakesSheet
          view={view}
          onClose={() => setOpen(null)}
          onBack={() => setOpen('menu')}
          onSave={(config) => {
            send({ type: 'configure', config })
            setOpen(null)
          }}
        />
      )}
      {open === 'invite' && props.invite && (
        <Sheet title="Add a player" onClose={() => setOpen(null)} closeLabel="Done">
          {props.invite}
        </Sheet>
      )}
      {open === 'leave' && (
        <Sheet
          title="Leave the table?"
          onClose={() => setOpen(null)}
          closeLabel="Stay"
          actions={
            <button type="button" className="btn btn-danger" onClick={onLeave}>
              Leave
            </button>
          }
        >
          <p>{isHost ? 'The table stays open. Reopen it from Home game.' : 'Your seat is kept. Join again to come back.'}</p>
        </Sheet>
      )}
      {open === 'end' && props.onEnd && (
        <Sheet
          title="End the game for everyone?"
          onClose={() => setOpen(null)}
          closeLabel="Keep playing"
          actions={
            <button type="button" className="btn btn-danger" onClick={props.onEnd}>
              End game
            </button>
          }
        >
          <p>The table closes and its chips are gone.</p>
        </Sheet>
      )}
    </div>
  )
}

function Rebuy({ view, id, send, go }: { view: TableView; id: string; send: (c: Command) => void; go?: boolean }) {
  return (
    <button type="button" className={go ? 'btn-go btn-big' : 'btn'} onClick={() => send({ type: 'rebuy', id })}>
      Rebuy for {chips(view.config.startingStack)}
    </button>
  )
}

/** Before the first hand: the number everyone needs, and who is here. */
function Gathering({
  view,
  code,
  isHost,
  myId,
  onInvite,
  onOrder,
}: {
  view: TableView
  code: string | null
  isHost: boolean
  myId: string | null
  onInvite?: () => void
  onOrder: () => void
}) {
  return (
    <div className="gather">
      {code ? (
        <>
          <p className="muted">Join with room number</p>
          <p className="gather-code num">{code}</p>
          <ShareButton link={`${location.origin}${location.pathname}?room=${code}`} code={code} />
        </>
      ) : (
        <>
          <h1>Nearby table</h1>
          {onInvite && (
            <button type="button" className="btn" onClick={onInvite}>
              Add a player
            </button>
          )}
        </>
      )}
      <ul className="gather-who">
        {view.players.map((p) => (
          <li key={p.id} className={view.connected.includes(p.id) ? undefined : 'gather-away'}>
            <Face name={p.name} bot={false} me={p.id === myId} />
            <span>{p.id === myId ? 'You' : p.name}</span>
          </li>
        ))}
      </ul>
      {view.players.length === 0 && <p className="muted">Nobody has joined yet</p>}
      {isHost && view.players.length > 1 && (
        <button type="button" className="pill" onClick={onOrder}>
          Seat order
        </button>
      )}
    </div>
  )
}

/** Shares the room's link the way the phone does it, or copies it. */
function useShare(link: string, code: string): [string | null, () => void] {
  const [done, setDone] = useState<string | null>(null)
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: `Poker, room ${code}`, url: link })
      else {
        await navigator.clipboard.writeText(link)
        setDone('Link copied')
      }
    } catch {
      // Closed the share menu, or no clipboard: the room number is on screen either way.
    }
  }
  return [done, () => void share()]
}

function ShareButton({ link, code }: { link: string; code: string }) {
  const [done, share] = useShare(link, code)
  return (
    <button type="button" className="btn" onClick={share}>
      {done ?? 'Share the link'}
    </button>
  )
}

function ShareRow({ link, code }: { link: string; code: string }) {
  const [done, share] = useShare(link, code)
  return <LinkRow label="Share the link" note={done ?? link.replace(/^https?:\/\//, '')} onClick={share} />
}

function Players({ view, myId, editing, send }: { view: TableView; myId: string | null; editing: boolean; send: (c: Command) => void }) {
  const [removing, setRemoving] = useState<string | null>(null)
  if (view.players.length === 0) return <p className="muted">Nobody has joined yet.</p>
  return (
    <ul className="players">
      {view.players.map((p, i) => (
        <li key={p.id} className="row">
          <Face name={p.name} bot={false} me={p.id === myId} />
          <span className="row-main">
            {p.name}
            <small className="num">
              {p.isEliminated ? 'Out' : chips(p.stack)}
              {!view.connected.includes(p.id) && ', offline'}
            </small>
          </span>
          {editing &&
            (removing === p.id ? (
              <span className="players-edit">
                <button type="button" className="pill" onClick={() => setRemoving(null)}>
                  Keep
                </button>
                <button type="button" className="pill btn-danger" onClick={() => send({ type: 'remove', id: p.id })}>
                  Remove
                </button>
              </span>
            ) : (
              <span className="players-edit">
                <button type="button" className="pill" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => send({ type: 'move', id: p.id, toIndex: i - 1 })}>
                  Up
                </button>
                <button
                  type="button"
                  className="pill"
                  aria-label={`Move ${p.name} down`}
                  disabled={i === view.players.length - 1}
                  onClick={() => send({ type: 'move', id: p.id, toIndex: i + 1 })}
                >
                  Down
                </button>
                <button type="button" className="pill" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p.id)}>
                  Remove
                </button>
              </span>
            ))}
        </li>
      ))}
    </ul>
  )
}

function StakesSheet({
  view,
  onClose,
  onBack,
  onSave,
}: {
  view: TableView
  onClose: () => void
  onBack: () => void
  onSave: (config: HomeConfig) => void
}) {
  const [draft, setDraft] = useState<HomeConfig>(() => ({ ...view.config, levelMinutes: view.config.levelMinutes ?? 0 }))
  return (
    <Sheet
      title="Stakes"
      onClose={onClose}
      onBack={onBack}
      closeLabel="Cancel"
      actions={
        <button type="button" className="btn-go" onClick={() => onSave(draft)}>
          Save
        </button>
      }
    >
      <Stakes config={draft} onChange={setDraft} stackLabel="New players start with" />
      {view.clock && <p className="muted">These are the blinds of level 1. The clock stays on level {view.clock.level}.</p>}
    </Sheet>
  )
}

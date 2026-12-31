import { useEffect, useMemo, useState } from 'react'
import type { ActionType, GameState } from '../poker/game-state'
import { getLegalActions, maxRaiseTargetAmount, minRaiseTargetAmount } from '../poker/betting'
import type { PlayerState } from '../poker/player'
import { totalPot } from '../poker/pot'
import { positionLabels, POSITION_NAMES } from '../poker/position'
import { cardToString } from '../poker/card'
import { estimateHandOdds } from '../poker/equity'
import { currentHandName } from '../poker/hand-name'
import type { TournamentHudInfo } from '../game/tournament'
import type { HandRecord } from '../review/log'
import { reviewHand } from '../review/hand-review'
import type { ReadLine } from '../review/table-read'
import { PRO } from '../ai/psychology/profile'
import { useLook } from '../game/settings'
import { ordinal } from '../utils/format'
import { readEnum, writeString } from '../utils/storage'
import { lastActionThisStreet } from './street-action'
import type { Hint, SessionStats, Speed } from './useHoldemGame'
import { HandEnd } from './HandEnd'
import { asChips, ChevronDown, Choice, Field, LinkRow, signedChips, Toggle } from './parts'
import { chips } from './slider'
import { Dial } from './first/Dial'
import { Room } from './first/Room'
import { Rail } from './Rail'
import { handOutcome } from './result'
import { announce, sayLine } from './say'
import { Sheet } from './Sheet'
import { HistorySheet, LeaveSheet, PositionsSheet, ReviewSheet, YourHandSheet } from './sheets'
import { Stage, type StageHero, type StageSeat, type View } from './Stage'

/** How long the board and the shown cards stay before the result takes over. */
export const SHOWDOWN_MS = 1100

const VIEWS = [
  { id: 'hand', name: 'Hand' },
  { id: 'table', name: 'Table' },
] as const

const SPEEDS = [
  { id: 'slow', name: 'Slow' },
  { id: 'normal', name: 'Normal' },
  { id: 'fast', name: 'Fast' },
] as const

type Open = 'menu' | 'history' | 'hand' | 'positions' | 'review' | 'hint' | 'leave' | null

interface TableProps {
  state: GameState
  /** Where you are playing: a city, or the kind of game. */
  place: string
  humanIds: string[]
  isSolo: boolean
  activeHumanId: string | null
  isHumanTurn: boolean
  needsReveal: boolean
  onRevealCurrentPlayer: () => void
  waitingOn: string | null
  dealingStreet: string | null
  session: SessionStats
  speed: Speed
  onSpeed: (speed: Speed) => void
  paused: boolean
  onSetPaused: (paused: boolean) => void
  onStep: () => void
  onSkipToEnd: () => void
  /** Fast-forwards the opponents and stops when the action reaches the hero. */
  onSkipToMyTurn: () => void
  isSpectating: boolean
  autoNextHand: boolean
  onSetAutoNextHand: (value: boolean) => void
  onAction: (type: ActionType, amount?: number) => void
  onNextHand: () => void
  onExit: () => void
  showHandOdds: boolean
  startingStack: number
  /** False once fewer than two players still have chips: the table is finished. */
  canStartHand: boolean
  tournament?: TournamentHudInfo
  /** Quick play with rising blinds: how many hands are left at this level, the one in progress included. */
  blindsRiseIn?: number
  /** Quick Play: no buy-in was taken, so leaving isn't a cash-out. */
  practice?: boolean
  /** What the bots have learned about you, for the leave screen. Absent in pass-and-play. */
  readOnYou?: () => ReadLine[]
  /** Hand review on: the hand just finished. */
  reviewHand?: HandRecord | null
  /** Hints on: the solve's mix and a professional's choice, on your turn. */
  hint?: Hint | null
}

const inHands = (n: number) => `In ${n} hand${n === 1 ? '' : 's'}`

export function Table(props: TableProps) {
  const { state, isSolo, isHumanTurn, needsReveal, dealingStreet, paused, isSpectating, canStartHand, tournament } = props
  const { onNextHand, onSkipToEnd, onSkipToMyTurn, onSetPaused, onStep } = props

  const first = useLook() === 'first-seat'
  const [view, setViewState] = useState<View>(() => readEnum('poker.view', ['hand', 'table'] as const, 'hand'))
  const setView = (next: View) => {
    setViewState(next)
    writeString('poker.view', next)
  }
  const [open, setOpen] = useState<Open>(null)
  const [fromMenu, setFromMenu] = useState(false)
  const show = (what: Open, viaMenu = false) => {
    setFromMenu(viaMenu)
    setOpen(what)
  }
  const frame = { onClose: () => setOpen(null), onBack: fromMenu ? () => show('menu') : undefined }

  const me = state.players.find((p) => p.id === props.activeHumanId)
  const current = state.handInProgress ? state.players[state.currentPlayerIndex] : undefined
  const positions = positionLabels(state)
  const dealerId = state.players[state.dealerIndex]?.id
  const people = useMemo(() => new Set(props.humanIds), [props.humanIds])
  // The one person playing is "You"; around a shared device everyone keeps their name.
  const youId = isSolo ? (props.humanIds[0] ?? null) : null

  const over = !state.handInProgress && state.lastResults.length > 0
  const outcome = useMemo(() => (over ? handOutcome(state, youId) : null), [over, state, youId])

  // Blinds that rose with this hand are news for its first round.
  const [blinds, setBlinds] = useState({ hand: state.handNumber, big: state.config.bigBlind, rose: false })
  if (blinds.hand !== state.handNumber) {
    setBlinds({ hand: state.handNumber, big: state.config.bigBlind, rose: state.config.bigBlind > blinds.big })
  }

  // After a showdown the board stays a moment, so the last card is seen before the result.
  const showdown = over && state.street === 'showdown' && Boolean(outcome && !outcome.folded)
  const [settledHand, setSettledHand] = useState<number | null>(null)
  useEffect(() => {
    if (!showdown) return
    const id = setTimeout(() => setSettledHand(state.handNumber), SHOWDOWN_MS)
    return () => clearTimeout(id)
  }, [showdown, state.handNumber])
  const settled = over && (!showdown || settledHand === state.handNumber)

  // Keyed by the cards themselves: the state object changes with every action.
  const holeKey = me?.holeCards.map(cardToString).join('') ?? ''
  const boardKey = state.communityCards.map(cardToString).join('')
  const odds = useMemo(() => {
    if (!props.showHandOdds || !me || me.holeCards.length < 2) return null
    return estimateHandOdds(me.holeCards, state.communityCards)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.showHandOdds, holeKey, boardKey])
  const madeHand = useMemo(() => {
    if (!me || me.holeCards.length < 2) return null
    return currentHandName(me.holeCards, state.communityCards)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holeKey, boardKey])

  const reviewable = props.reviewHand ?? null
  const reviewSummary = useMemo(() => {
    if (!reviewable) return null
    const { decisions, covered, offBook } = reviewHand(reviewable, { equity: false })
    if (decisions.length === 0) return 'No decision to review'
    const count = `${decisions.length} decision${decisions.length === 1 ? '' : 's'}`
    if (covered === 0) return `${count}, no solve covered them`
    return offBook === 0 ? `${count}, none off the book` : `${count}, ${offBook} off the book`
  }, [reviewable])

  const pot = over ? state.lastResults.reduce((s, r) => s + r.potAmount, 0) : totalPot(state.players)
  // A short stack calls for less, and can only win that much from each player.
  const toCall = me ? Math.min(Math.max(state.currentBet - me.betThisStreet, 0), me.stack) : 0
  const winnable = me
    ? state.players.reduce((sum, p) => sum + Math.min(p.totalContributed, me.totalContributed + toCall), 0)
    : 0
  const net = youId !== null ? (props.session.netByPlayer[youId] ?? 0) : null
  const canSkip = Boolean(isSolo && state.handInProgress && !isHumanTurn && !isSpectating && !needsReveal && !paused)

  /**
   * Space skips whatever you are waiting for: deal the next hand, run out a
   * hand you can no longer act in, or go straight to your turn. P pauses, S
   * plays one move while paused, R opens the review of the last hand.
   */
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || open) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const key = event.key.toLowerCase()
      if (key === 'r' && over && reviewable) show('review')
      else if (key === ' ') {
        // A focused button keeps its own Space.
        if (target?.closest('button, a')) return
        if (over && canStartHand) onNextHand()
        else if (isSpectating) onSkipToEnd()
        else if (canSkip) onSkipToMyTurn()
        else return
        event.preventDefault()
      } else if (key === 'p') onSetPaused(!paused)
      else if (key === 's' && paused) onStep()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, over, reviewable, canStartHand, isSpectating, canSkip, paused, onNextHand, onSkipToEnd, onSkipToMyTurn, onSetPaused, onStep])

  // Everyone else, clockwise from your left. In pass-and-play the seats keep
  // still between turns, so the table is drawn from the first person's chair.
  const anchor = Math.max(0, state.players.findIndex((p) => p.id === (me?.id ?? props.humanIds[0])))
  const around = [...state.players.slice(anchor + 1), ...state.players.slice(0, anchor + 1)]
  const seats: StageSeat[] = around
    .filter((p) => p.id !== me?.id && !(needsReveal && p.id === current?.id))
    .map((p) => {
      const did = over ? undefined : lastActionThisStreet(state.handLog, p, state.street, state.currentBet)
      const shown = state.street === 'showdown' && !p.folded && !outcome?.folded
      return {
        id: p.id,
        name: p.name,
        human: people.has(p.id),
        stack: p.stack,
        bet: over ? 0 : p.betThisStreet,
        note: did === 'Check' ? 'Checks' : undefined,
        status: p.isEliminated ? 'Out' : p.folded ? 'Folded' : p.isAllIn && !over ? 'All in' : undefined,
        dim: p.folded || p.isEliminated || (over && !outcome?.winnerIds.has(p.id)),
        acting: !paused && p.id === current?.id,
        dealer: p.id === dealerId,
        winner: outcome?.winnerIds.has(p.id),
        cards: shown ? p.holeCards : undefined,
      }
    })

  const rank = (id: string) => {
    const mine = state.players.find((p) => p.id === id)?.stack ?? 0
    return 1 + state.players.filter((p) => p.stack > mine).length
  }
  const inPlay = state.players.filter((p) => p.stack > 0).length
  const outAt = me ? state.eliminationOrder.indexOf(me.id) : -1
  const lastIn = [...state.players].sort((a, b) => b.stack - a.stack)[0].name
  const tableWon = !canStartHand && (me?.stack ?? 0) > 0

  const heroPlayer = me ?? (needsReveal ? current : undefined)
  const extras =
    isHumanTurn && (props.hint || odds) ? (
      <>
        {props.hint && (
          <button type="button" className="pill" onClick={() => show('hint')}>
            Hint
          </button>
        )}
        {odds && (
          <button type="button" className="pill" onClick={() => show('hand')}>
            Odds
          </button>
        )}
      </>
    ) : undefined

  const say = over
    ? { text: settled && outcome ? outcome.headline : 'Showdown', sub: outcome?.pots.join('. '), always: true }
    : needsReveal && current
      ? { text: `Pass to ${current.name}`, sub: 'Cards stay face down until then', always: true }
      : sayLine({
          state,
          meId: me?.id ?? null,
          myTurn: isHumanTurn,
          dealingStreet,
          paused,
          blindsUp: blinds.rose,
        })

  const spot = `${state.handNumber}:${state.actionHistory.length}`
  const decision = (me: PlayerState) => ({
    legalActions: getLegalActions(state, me.id),
    toCall,
    minRaiseTo: minRaiseTargetAmount(state),
    maxRaiseTo: maxRaiseTargetAmount(state, me.id),
    stack: me.stack,
    pot: totalPot(state.players),
    step: Math.max(1, Math.round(state.config.bigBlind / 2)),
    canBeCalled: state.players.some((p) => p.id !== me.id && !p.folded && !p.isAllIn && !p.isEliminated),
    onAction: props.onAction,
  })

  const short = first || view === 'table'
  const hero: StageHero | null = heroPlayer
    ? {
        name: isSolo ? 'You' : heroPlayer.name,
        cards: me ? (me.isEliminated && me.holeCards.length === 0 ? null : me.holeCards) : 'back',
        label: heroPlayer.isEliminated
          ? short
            ? 'Out'
            : 'You’re out'
          : heroPlayer.isAllIn && !over
            ? 'All in'
            : short
              ? chips(heroPlayer.stack)
              : `${isSolo ? 'You have' : `${heroPlayer.name} has`} ${chips(heroPlayer.stack)}`,
        bet: over ? 0 : heroPlayer.betThisStreet,
        dim: heroPlayer.folded,
        dealer: heroPlayer.id === dealerId,
        extras,
      }
    : null

  const ended = !first && settled && outcome && view === 'hand'

  return (
    <div className="table" data-view={first ? undefined : view} data-first={first || undefined} data-end={ended ? '' : undefined}>
      <header className="table-top">
        <button type="button" className="place" aria-haspopup="dialog" onClick={() => show('menu')}>
          {props.place}
          <ChevronDown />
        </button>
        {first ? (
          extras && <div className="fs-extras">{extras}</div>
        ) : (
          <Choice label="View" value={view} options={VIEWS} onChange={setView} />
        )}
      </header>

      <main
        className="table-main"
        onClick={(event) => {
          // The table is the biggest target there is while you wait.
          if (canSkip && !(event.target as HTMLElement).closest('button, input, a')) onSkipToMyTurn()
        }}
      >
        {ended ? (
          <HandEnd outcome={outcome} board={state.communityCards} people={people} mine={me?.holeCards} />
        ) : first ? (
          <Room place={props.place} say={say} board={state.communityCards} pot={pot} seats={seats} hero={hero} />
        ) : (
          <Stage
            view={view}
            say={say}
            board={state.communityCards}
            pot={`Pot ${chips(pot)}`}
            seats={seats}
            hero={hero}
          />
        )}
      </main>

      <footer className={`table-foot${over ? ' table-foot-end' : ''}`}>
        {/* Keyed, so a press that starts on one step can't land on a button of the next. */}
        {over && !canStartHand ? (
          <div className="foot-end" key="done">
            <p>
              <strong>{!isSolo ? `${lastIn} took the table` : tableWon ? 'You took the table' : 'You’re out of chips'}</strong>
              <span className="muted">{tableWon || !isSolo ? 'Nobody is left to deal to.' : 'That was your last chip here.'}</span>
            </p>
            <button type="button" className="btn-go btn-big" onClick={() => show('leave')}>
              {tournament ? 'Finish' : props.practice ? 'Leave table' : 'Cash out'}
            </button>
          </div>
        ) : over && isSolo && me?.stack === 0 ? (
          <div className="foot-end" key="out">
            <p>
              <strong>You’re out of chips</strong>
            </p>
            <button type="button" className="btn foot-review" onClick={onNextHand}>
              Watch
            </button>
            {/* Nothing is left to lose here, so no question first. */}
            <button type="button" className="btn-go btn-big" onClick={props.onExit}>
              {tournament ? 'See result' : 'Leave table'}
            </button>
          </div>
        ) : over ? (
          <div className="foot-end" key="end">
            <p className="foot-standing">
              {me && (
                <>
                  <strong>
                    {isSolo ? 'You have' : `${me.name} has`} {chips(me.stack)}
                  </strong>
                  <span className="muted">
                    {me.stack > 0
                      ? `${ordinal(rank(me.id))} of ${inPlay}${tournament?.bubble ? `, top ${tournament.placesPaid} paid` : ''}`
                      : 'Out of chips'}
                  </span>
                </>
              )}
            </p>
            {reviewable && (
              <button type="button" className="btn foot-review" onClick={() => show('review')} title={reviewSummary ?? undefined}>
                Review
              </button>
            )}
            <button type="button" className="btn-go btn-big" onClick={onNextHand}>
              Next hand
            </button>
          </div>
        ) : isHumanTurn && me ? (
          first ? (
            <Dial key={spot} {...decision(me)} />
          ) : (
            <Rail key={spot} unit={state.config.bigBlind} {...decision(me)} />
          )
        ) : needsReveal && current ? (
          <div className="foot-wait" key={`pass-${current.id}`}>
            <button type="button" className="btn-go btn-big" onClick={props.onRevealCurrentPlayer}>
              I’m {current.name}
            </button>
          </div>
        ) : paused ? (
          <div className="foot-wait" key="paused">
            <button type="button" className="btn" onClick={onStep}>
              Next move
            </button>
            <button type="button" className="btn-go" onClick={() => onSetPaused(false)}>
              Resume
            </button>
          </div>
        ) : (
          <div className="foot-wait" key={isSpectating ? 'watch' : 'wait'}>
            <p className="muted">
              {isSpectating
                ? isSolo
                  ? me?.isAllIn
                    ? 'You’re all in'
                    : me?.isEliminated
                      ? 'You’re out'
                      : 'You folded'
                  : 'The hand plays on'
                : props.waitingOn && !dealingStreet
                  ? `Waiting for ${props.waitingOn}`
                  : 'Dealing'}
            </p>
            {(isSpectating || canSkip) && (
              <button type="button" className="btn" onClick={isSpectating ? onSkipToEnd : onSkipToMyTurn}>
                {isSpectating ? 'Skip to the end' : 'Skip'}
              </button>
            )}
          </div>
        )}
      </footer>

      <div className="sr-only" role="status" aria-live="polite">
        {announce(state.handLog, isHumanTurn, toCall)}
      </div>

      {open === 'menu' && (
        <Sheet
          title={props.place}
          onClose={() => setOpen(null)}
          actions={
            <button type="button" className="btn" onClick={() => show('leave', true)}>
              {tournament ? 'Quit tournament' : 'Leave table'}
            </button>
          }
        >
          <dl className="facts">
            <dt>Blinds</dt>
            <dd>
              {chips(state.config.smallBlind)} / {chips(state.config.bigBlind)}
              {state.config.ante > 0 && `, ante ${chips(state.config.ante)}`}
            </dd>
            {props.blindsRiseIn !== undefined && (
              <>
                <dt>Next rise</dt>
                <dd>{inHands(props.blindsRiseIn)}</dd>
              </>
            )}
            {tournament && (
              <>
                <dt>Level</dt>
                <dd>{tournament.level}</dd>
                <dt>Next level</dt>
                <dd>{inHands(tournament.handsUntilNextLevel)}</dd>
                <dt>Players left</dt>
                <dd>
                  {tournament.playersRemaining} of {tournament.fieldSize}{' '}
                  <span className="muted">
                    {tournament.bubble ? 'next one out gets nothing' : `top ${tournament.placesPaid} paid`}
                  </span>
                </dd>
              </>
            )}
            <dt>Hand</dt>
            <dd>{state.handNumber}</dd>
            {net !== null && !tournament && (
              <>
                <dt>So far</dt>
                <dd className={net > 0 ? 'up' : undefined}>{signedChips(net)}</dd>
              </>
            )}
          </dl>
          <LinkRow label="This hand" onClick={() => show('history', true)} />
          {me && !me.isEliminated && <LinkRow label="Your hand" end={madeHand} onClick={() => show('hand', true)} />}
          {reviewable && <LinkRow label="Review last hand" note={reviewSummary} onClick={() => show('review', true)} />}
          <LinkRow label="Positions" end={me && positions.get(me.id)} onClick={() => show('positions', true)} />
          <Toggle label="Pause" on={paused} onChange={onSetPaused} />
          <Toggle label="Deal the next hand by itself" on={props.autoNextHand} onChange={props.onSetAutoNextHand} />
          <Field label="Speed">
            <Choice label="Speed" value={props.speed} options={SPEEDS} onChange={props.onSpeed} />
          </Field>
        </Sheet>
      )}
      {open === 'history' && <HistorySheet log={state.handLog} activeId={me?.id ?? null} {...frame} />}
      {open === 'positions' && (
        <PositionsSheet at={new Map(state.players.flatMap((p) => (positions.has(p.id) ? [[positions.get(p.id)!, p.id === youId ? 'You' : p.name]] : [])))} {...frame} />
      )}
      {open === 'hand' && me && (
        <YourHandSheet
          madeHand={madeHand}
          position={positions.has(me.id) ? POSITION_NAMES[positions.get(me.id)!].replace(' — ', ': ') : undefined}
          potOdds={toCall > 0 && !over ? toCall / (winnable + toCall) : null}
          odds={odds}
          {...frame}
        />
      )}
      {open === 'hint' && props.hint && (
        <Sheet title="Hint" {...frame}>
          <dl className="facts">
            {props.hint.book && (
              <>
                <dt>Book</dt>
                <dd>{asChips(props.hint.book)}</dd>
              </>
            )}
            {props.hint.pro && (
              <>
                <dt>{PRO.name}</dt>
                <dd>{asChips(props.hint.pro)}</dd>
              </>
            )}
          </dl>
          <p className="muted note">
            Book is the solved strategy. {PRO.name} is a professional who sees only what you see.
          </p>
        </Sheet>
      )}
      {open === 'review' && reviewable && <ReviewSheet hand={reviewable} {...frame} />}
      {open === 'leave' && (
        <LeaveSheet
          handsPlayed={props.session.handsPlayed}
          net={net}
          stack={state.players.find((p) => p.id === props.humanIds[0])?.stack ?? props.startingStack}
          startingStack={props.startingStack}
          handInProgress={state.handInProgress}
          practice={props.practice}
          read={props.readOnYou?.()}
          tournament={
            tournament && {
              place: outAt >= 0 ? tournament.fieldSize - outAt : tournament.playersRemaining,
              fieldSize: tournament.fieldSize,
              out: outAt >= 0,
            }
          }
          onConfirm={props.onExit}
          {...frame}
        />
      )}
    </div>
  )
}

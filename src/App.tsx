import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Home } from './ui/Home'
import { HomeGame } from './ui/HomeGame'
import { Setup } from './ui/Setup'
import { Sheet } from './ui/Sheet'
import { TournamentResults } from './ui/TournamentResults'
import { YourPlay } from './ui/YourPlay'
import { SettingsScreen } from './ui/Settings'
import { TableSeating } from './ui/TableSeating'
import { TourHub } from './ui/TourHub'
import { HostEntry, JoinEntry, type HostSetup } from './ui/home/HomeEntry'
import { RoomScreen } from './ui/home/HomeScreens'
import { NearbyIntro } from './ui/home/NearbyIntro'
import { NearbyHostScreen } from './ui/home/NearbyHostScreen'
import { NearbyJoin } from './ui/home/NearbyJoin'
import { loadNearbyRoom, type NearbyStart } from './home/p2p'
import { isRoomCode } from './home/room'
import { loadHost, loadMe, saveHost, saveMe } from './home/saved'
import { createRoom, roomStatus, type RoomInfo } from './home/socket'
import type { TournamentOutcome } from './ui/TournamentResults'
import { Table } from './ui/Table'
import { money } from './ui/parts'
import { placeOnLeaving } from './ui/result'
import { useHoldemGame } from './ui/useHoldemGame'
import type { GameConfigOptions, SavedConfig } from './ui/useHoldemGame'
import {
  applyBuyIn,
  canAffordBuyIn,
  claimDailyStake,
  defaultProfile,
  loadProfile,
  recordTournamentResult,
  saveProfile,
  type Profile,
} from './game/profile'
import {
  blindLevel,
  handsUntilNextLevel,
  isTournamentOver,
  tournamentHudInfo,
  tournamentStandings,
  type Standing,
  type TournamentStructure,
} from './game/tournament'
import { profileAfterTableExit } from './game/mode'
import { profileAtStrength } from './game/table-strength'
import { RivalSession, emptyRivals, loadRivals, planTable, saveRivals, type SeatPlan } from './game/rivals'
import { clearSavedGame, loadSavedGame, saveGame, type SavedTable } from './game/saved-game'
import { clearReview } from './review/log'
import { createRng } from './utils/random'
import {
  FIELD_SIZE,
  cityById,
  loadTour,
  newTour,
  planEvent,
  prizeFor,
  purseFor,
  recordTourResult,
  saveTour,
  structureFor,
  type City,
  type TourData,
  prizesFor,
} from './game/tour'

interface CashEntry {
  mode: 'cash'
  buyIn: number
}

/** Quick Play: nothing was bought in, so there is nothing to settle on the way out. */
interface QuickEntry {
  mode: 'quick'
  buyIn: 0
}

interface TournamentGameEntry {
  mode: 'tournament'
  buyIn: number
  fieldSize: number
  structure: TournamentStructure
  prizePool: number
  /** The World Tour city this table is in. */
  cityId: string
}

type GameEntry = CashEntry | QuickEntry | TournamentGameEntry

type Screen =
  | { kind: 'lobby' }
  | { kind: 'cash-setup' }
  | { kind: 'quick-setup' }
  | { kind: 'seating'; config: GameConfigOptions; entry: CashEntry | TournamentGameEntry; seats: SeatPlan[]; title: string; detail: string }
  | { kind: 'game'; config: GameConfigOptions; entry: GameEntry; saved?: SavedTable<SavedConfig> }
  | { kind: 'results'; outcome: TournamentOutcome }
  | { kind: 'tour' }
  | { kind: 'home-game' }
  | { kind: 'home-host-setup' }
  | { kind: 'home-join'; code: string }
  | { kind: 'home-room'; code: string; playerId: string; seatKey: string; name?: string; hostToken?: string }
  | { kind: 'nearby-intro' }
  | { kind: 'nearby-host-setup' }
  | { kind: 'nearby-host'; resume?: boolean; setup?: HostSetup; start: NearbyStart }
  | { kind: 'nearby-join' }
  | { kind: 'your-play' }
  | { kind: 'settings' }

interface TournamentExitPayload {
  standings: Standing[]
  names: Record<string, string>
  humanId: string
  /** True when the human left before the tournament actually concluded, by quitting or after busting. */
  forfeited: boolean
  /** They had no chips left, so their place was settled when they went out. */
  busted: boolean
  handsPlayed: number
  biggestPot: number
}

interface GameScreenProps {
  config: GameConfigOptions
  entry: GameEntry
  /** Set when this table was left open and is being picked up again. */
  saved?: SavedTable<SavedConfig>
  onTableExit: (finalStack: number, handsPlayed: number, biggestPot: number) => void
  onTournamentExit: (payload: TournamentExitPayload) => void
}

/**
 * Wraps the table with the one thing neither `useHoldemGame` nor `Table`
 * know anything about: what kind of session this is, and what "leaving"
 * means for it. A cash game's stack converts back to bankroll at face value;
 * a tournament's doesn't — a bust or a quit is the only outcome the profile
 * ever sees.
 */
function GameScreen({ config, entry, saved, onTableExit, onTournamentExit }: GameScreenProps) {
  const onSave = useCallback((table: SavedTable<SavedConfig>) => saveGame(entry, table), [entry])
  const game = useHoldemGame(config, saved, onSave)
  const reportedRef = useRef(false)

  // A tournament ending on its own (down to one seat) has no button press to
  // hang the profile update on, so it's caught here instead: once a hand
  // finishes and only one player is left, that's the whole session.
  useEffect(() => {
    if (entry.mode !== 'tournament' || reportedRef.current) return
    if (!game.state || game.state.handInProgress) return
    if (!isTournamentOver(game.state)) return

    reportedRef.current = true
    const names = Object.fromEntries(game.state.players.map((p) => [p.id, p.name]))
    onTournamentExit({
      standings: tournamentStandings(game.state, entry.fieldSize),
      names,
      humanId: game.humanIds[0],
      forfeited: false,
      busted: false,
      handsPlayed: game.session.handsPlayed,
      biggestPot: game.session.biggestPot,
    })
  }, [game.state, game.humanIds, game.session, entry, onTournamentExit])

  if (!game.state) {
    return <main className="loading muted">Dealing…</main>
  }

  const tournamentHud =
    entry.mode === 'tournament' ? tournamentHudInfo(game.state, entry.structure, entry.fieldSize) : undefined

  const handleExit = () => {
    if (reportedRef.current) return
    const humanId = game.humanIds[0]
    const finalStack = game.state?.players.find((p) => p.id === humanId)?.stack ?? config.startingStack

    if (entry.mode !== 'tournament') {
      onTableExit(finalStack, game.session.handsPlayed, game.session.biggestPot)
      return
    }

    reportedRef.current = true
    // A voluntary quit only tells the app one thing for certain: how many
    // seats (including this one) were still alive the moment it happened.
    // That's the human's finish; the rest of the field's eventual order was
    // never played out, so this reports just the one row rather than
    // guessing at standings nobody simulated.
    const { position, busted } = placeOnLeaving(game.state, humanId, entry.fieldSize)
    const names = Object.fromEntries((game.state?.players ?? []).map((p) => [p.id, p.name]))
    onTournamentExit({
      standings: [{ playerId: humanId, position }],
      names,
      humanId,
      forfeited: true,
      busted,
      handsPlayed: game.session.handsPlayed,
      biggestPot: game.session.biggestPot,
    })
  }

  return (
    <Table
      place={placeOf(entry)}
      state={game.state}
      humanIds={game.humanIds}
      isSolo={game.isSolo}
      activeHumanId={game.activeHumanId}
      isHumanTurn={game.isHumanTurn}
      needsReveal={game.needsReveal}
      onRevealCurrentPlayer={game.revealCurrentPlayer}
      waitingOn={game.waitingOn}
      dealingStreet={game.dealingStreet}
      session={game.session}
      speed={game.speed}
      onSpeed={game.setSpeed}
      paused={game.paused}
      onSetPaused={game.setPaused}
      onStep={game.step}
      onSkipToEnd={game.skipToEnd}
      onSkipToMyTurn={game.skipToMyTurn}
      isSpectating={game.isSpectating}
      autoNextHand={game.autoNextHand}
      onSetAutoNextHand={game.setAutoNextHand}
      onAction={game.humanAct}
      onNextHand={game.startHand}
      onExit={handleExit}
      showHandOdds={config.showHandOdds}
      startingStack={config.startingStack}
      canStartHand={game.canStartHand()}
      tournament={tournamentHud}
      blindsRiseIn={
        entry.mode === 'quick' && config.handsPerLevel
          ? handsUntilNextLevel({ handsPerLevel: config.handsPerLevel }, Math.max(game.state.handNumber - 1, 0))
          : undefined
      }
      practice={entry.mode === 'quick'}
      readOnYou={game.isSolo ? game.readOnYou : undefined}
      reviewHand={config.handReview ? game.lastHand : null}
      hint={game.hint}
    />
  )
}

/** The table that was open when the app was closed, ready to go on. */
function savedScreen(): Extract<Screen, { kind: 'game' }> | null {
  const game = loadSavedGame<SavedConfig, GameEntry>()
  if (!game) return null
  const { config, rivals } = game.table
  return {
    kind: 'game',
    config: rivals ? { ...config, rivals: RivalSession.resume(loadRivals(), rivals, saveRivals) } : config,
    entry: game.entry,
    saved: game.table,
  }
}

/** A saved table that can't be opened must not keep the app from opening. */
class TableGuard extends Component<{ onBroken: () => void; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  componentDidCatch() {
    this.props.onBroken()
  }
  render() {
    return this.state.broken ? null : this.props.children
  }
}

function App() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile())
  // A shared link (.../?room=1234) opens straight onto joining that room.
  const [linkedRoom] = useState(() => {
    const code = new URLSearchParams(location.search).get('room')
    return code && isRoomCode(code) ? code : null
  })
  const [screen, setScreen] = useState<Screen>(() => 
    linkedRoom ? { kind: 'home-join', code: linkedRoom } : (savedScreen() ?? { kind: 'lobby' }),
  )
  const [pendingNearby, setPendingNearby] = useState<HostSetup | null>(null)
  const [tour, setTour] = useState<TourData>(() => loadTour())
  useEffect(() => {
    saveTour(tour)
  }, [tour])

  // The bankroll has to survive a closed tab, so every change to it is
  // written straight through. The table in progress is saved on its own
  // (game/saved-game.ts).
  useEffect(() => {
    saveProfile(profile)
  }, [profile])

  const goLobby = () => setScreen({ kind: 'lobby' })
  /** Settled, or thrown away: there is nothing to come back to. */
  const closeTable = () => {
    clearSavedGame()
    goLobby()
  }
  const goHomeGame = () => setScreen({ kind: 'home-game' })

  // The room you were hosting: is it still there, and how many are seated? Asked of the server whenever a screen that offers it opens.
  const savedRoom = loadHost()?.code ?? null
  const [fetchedRoom, setFetchedRoom] = useState<{ code: string; info: RoomInfo | null } | null>(null)
  const offersRoom = screen.kind === 'home-game'
  useEffect(() => {
    if (!savedRoom || !offersRoom) return
    let current = true
    void roomStatus(savedRoom).then((info) => {
      if (current) setFetchedRoom({ code: savedRoom, info })
    })
    return () => {
      current = false
    }
  }, [savedRoom, offersRoom])
  const savedRoomStatus = fetchedRoom?.code === savedRoom ? fetchedRoom.info : null

  /** Makes the room on the server; returns a message to show if that failed. */
  const handleOpenRoom = async ({ config, hostName, cards }: HostSetup): Promise<string | null> => {
    let room: { code: string; hostToken: string }
    try {
      room = await createRoom(config, cards)
    } catch (error) {
      return error instanceof Error ? error.message : 'Couldn’t open a room.'
    }
    const me = loadMe()
    if (hostName) saveMe({ ...me, name: hostName })
    saveHost({ ...room, playerId: me.playerId, seatKey: me.seatKey })
    setScreen({ kind: 'home-room', code: room.code, playerId: me.playerId, seatKey: me.seatKey, name: hostName ?? undefined, hostToken: room.hostToken })
    return null
  }

  /** Back to the room this phone is hosting: the seat and dealer's rights come back with the token. */
  const handleResumeRoom = () => {
    const saved = loadHost()
    if (!saved) return
    setScreen({ kind: 'home-room', code: saved.code, playerId: saved.playerId, seatKey: saved.seatKey, hostToken: saved.hostToken })
  }

  const handleJoinRoom = (code: string, name: string) => {
    const me = { ...loadMe(), name, code }
    saveMe(me)
    setScreen({ kind: 'home-room', code, playerId: me.playerId, seatKey: me.seatKey, name })
  }

  /** Opens a nearby table on this phone: no server, so nothing can fail but the browser itself. */
  const handleOpenNearby = async (setup: HostSetup, confirmed = false): Promise<string | null> => {
    // A new table overwrites the saved one, so ask first when there is an unfinished table.
    if (!confirmed && loadNearbyRoom()) {
      setPendingNearby(setup)
      return null
    }
    setPendingNearby(null)
    if (setup.hostName) saveMe({ ...loadMe(), name: setup.hostName })
    setScreen({ kind: 'nearby-host', setup, start: { config: setup.config, cards: setup.cards } })
    return null
  }

  const handleResumeNearby = () => {
    const saved = loadNearbyRoom()
    if (saved) setScreen({ kind: 'nearby-host', resume: true, start: { resume: saved } })
  }

  const leaveHome = () => {
    // Drop a ?room= link from the address bar, so a reload lands on the start screen rather than rejoining.
    if (location.search) history.replaceState(null, '', location.pathname)
    goHomeGame()
  }

  const handleStartQuick = (config: GameConfigOptions) => {
    setScreen({ kind: 'game', config, entry: { mode: 'quick', buyIn: 0 } })
  }

  /** Takes the buy-in and deals. The one place a game's money leaves the bankroll. */
  const beginGame = (config: GameConfigOptions, entry: CashEntry | TournamentGameEntry) => {
    if (!canAffordBuyIn(profile.bankroll, entry.buyIn)) return
    setProfile((p) => applyBuyIn(p, entry.buyIn))
    setScreen({ kind: 'game', config, entry })
  }

  /**
   * A solo table seats rivals and walk-ins, and you see who's there
   * before the buy-in is taken. Pass-and-play has no single "you" for a rival
   * to remember, so it deals straight in with a random table as before.
   */
  const toTable = (
    config: GameConfigOptions,
    entry: CashEntry | TournamentGameEntry,
    title: string,
    detail: string,
    seats: SeatPlan[],
  ) => {
    if (!canAffordBuyIn(profile.bankroll, entry.buyIn)) return
    if (config.humanCount !== 1) {
      beginGame(config, entry)
      return
    }
    setScreen({ kind: 'seating', config, entry, seats, title, detail })
  }

  const handleSit = () => {
    if (screen.kind !== 'seating') return
    const rivals = new RivalSession(loadRivals(), screen.seats, screen.config.startingStack, saveRivals)
    beginGame({ ...screen.config, rivals }, screen.entry)
  }

  const handleStartCash = (config: GameConfigOptions) => {
    toTable(
      config,
      { mode: 'cash', buyIn: config.startingStack },
      'Cash game',
      `Blinds ${config.smallBlind}/${config.bigBlind}, ${money(config.startingStack)} buy-in`,
      planTable(config.playerCount - 1, createRng()).map((seat) => ({
        ...seat,
        profile: profileAtStrength(seat.profile, config.strength ?? 'hard'),
      })),
    )
  }

  /** A World Tour table: the city's rivals and a walk-in, seated at the city's strength; the buy-in is taken when you sit. */
  const handlePlayCity = (city: City) => {
    toTable(
      tournamentConfig(structureFor(city), FIELD_SIZE),
      {
        mode: 'tournament',
        buyIn: city.buyIn,
        fieldSize: FIELD_SIZE,
        structure: structureFor(city),
        prizePool: purseFor(city),
        cityId: city.id,
      },
      city.city,
      `${city.room}, ${city.country}. Buy-in ${money(city.buyIn)}. Prizes ${prizesFor(city).map(money).join(', ')}.`,
      planEvent(city.id, createRng()),
    )
  }

  const handleTableExit = (finalStack: number, handsPlayed: number, biggestPot: number) => {
    if (screen.kind === 'game' && screen.entry.mode !== 'tournament') {
      const entry = screen.entry
      setProfile((p) => profileAfterTableExit(p, entry, { finalStack, handsPlayed, biggestPot }))
    }
    closeTable()
  }

  /** The table broke: the buy-in comes back. */
  const handleBrokenTable = () => {
    if (screen.kind === 'game') {
      const { buyIn } = screen.entry
      setProfile((p) => ({ ...p, bankroll: p.bankroll + buyIn }))
    }
    closeTable()
  }

  const handleStartOver = () => {
    clearSavedGame()
    clearReview()
    saveRivals(emptyRivals())
    setTour(newTour())
    setProfile(defaultProfile())
    goLobby()
  }

  const handleTournamentExit = (payload: TournamentExitPayload) => {
    if (screen.kind !== 'game' || screen.entry.mode !== 'tournament') {
      goLobby()
      return
    }
    clearSavedGame()
    const entry = screen.entry
    const finish = payload.standings.find((s) => s.playerId === payload.humanId)?.position ?? entry.fieldSize
    const city = cityById(entry.cityId)
    if (city) setTour((t) => recordTourResult(t, city.id, finish))
    // A quit pays exactly what that finish is worth, same as busting there
    // naturally would — real tournaments don't confiscate money you'd
    // already locked up just because you stopped playing it out. `forfeited`
    // only changes what the results screen says about the rest of the field.
    const prize = city ? prizeFor(city, finish) : 0

    setProfile((p) =>
      recordTournamentResult(p, {
        buyIn: entry.buyIn,
        finish,
        field: entry.fieldSize,
        prize,
        handsPlayed: payload.handsPlayed,
        biggestPot: payload.biggestPot,
      }),
    )
    setScreen({
      kind: 'results',
      outcome: {
        standings: payload.standings,
        names: payload.names,
        humanId: payload.humanId,
        fieldSize: entry.fieldSize,
        prizePool: entry.prizePool,
        buyIn: entry.buyIn,
        city: city?.city,
        cityId: city?.id,
        forfeited: payload.forfeited,
        busted: payload.busted,
      },
    })
  }

  switch (screen.kind) {
    case 'lobby':
      return (
        <Home
          profile={profile}
          tour={tour}
          openRoom={savedRoom}
          onTour={() => setScreen({ kind: 'tour' })}
          onQuick={() => setScreen({ kind: 'quick-setup' })}
          onCash={() => setScreen({ kind: 'cash-setup' })}
          onHomeGame={goHomeGame}
          onClaimDailyStake={() => setProfile((p) => claimDailyStake(p))}
          onYourPlay={() => setScreen({ kind: 'your-play' })}
          onSettings={() => setScreen({ kind: 'settings' })}
        />
      )
    case 'home-game':
      return (
        <HomeGame
          savedRoom={savedRoom}
          savedRoomStatus={savedRoomStatus}
          onHost={() => setScreen({ kind: 'home-host-setup' })}
          onResume={handleResumeRoom}
          onJoin={() => setScreen({ kind: 'home-join', code: '' })}
          onNearby={() => setScreen({ kind: 'nearby-intro' })}
          onResumeNearby={handleResumeNearby}
          // A shared link opens the app here, past a table that may still be open.
          onBack={() => setScreen(savedScreen() ?? { kind: 'lobby' })}
        />
      )
    case 'cash-setup':
      return <Setup key="cash" bankroll={profile.bankroll} onBack={goLobby} onStart={handleStartCash} />
    case 'quick-setup':
      return <Setup key="quick" variant="quick" onBack={goLobby} onStart={handleStartQuick} />
    case 'seating':
      return (
        <TableSeating
          seats={screen.seats}
          rivals={loadRivals()}
          title={screen.title}
          detail={screen.detail}
          city={screen.entry.mode === 'tournament' ? screen.entry.cityId : undefined}
          onSit={handleSit}
          onBack={() => setScreen({ kind: screen.entry.mode === 'tournament' ? 'tour' : 'cash-setup' })}
        />
      )
    case 'home-host-setup':
      return <HostEntry initialName={loadMe().name} onOpen={handleOpenRoom} onBack={goHomeGame} />
    case 'home-join':
      return <JoinEntry initialName={loadMe().name} initialCode={screen.code} lastCode={loadMe().code} onJoin={handleJoinRoom} onBack={leaveHome} />
    case 'nearby-intro':
      return <NearbyIntro onHost={() => setScreen({ kind: 'nearby-host-setup' })} onJoin={() => setScreen({ kind: 'nearby-join' })} onBack={goHomeGame} />
    case 'nearby-host-setup':
      return (
        <>
          <HostEntry nearby initialName={loadMe().name} onOpen={(setup) => handleOpenNearby(setup)} onBack={() => setScreen({ kind: 'nearby-intro' })} />
          {pendingNearby && (
            <Sheet
              title="Start a new table?"
              onClose={() => setPendingNearby(null)}
              closeLabel="Cancel"
              actions={
                <button type="button" className="btn btn-danger" onClick={() => void handleOpenNearby(pendingNearby, true)}>
                  Start new
                </button>
              }
            >
              <p>You have an unfinished nearby table on this phone. Starting a new one throws it away.</p>
            </Sheet>
          )}
        </>
      )
    case 'nearby-host':
      return <NearbyHostScreen start={screen.start} name={screen.setup?.hostName ?? undefined} onExit={goHomeGame} />
    case 'nearby-join':
      return <NearbyJoin initialName={loadMe().name} onBack={goHomeGame} />
    case 'home-room':
      return (
        <RoomScreen
          code={screen.code}
          playerId={screen.playerId}
          seatKey={screen.seatKey}
          name={screen.name}
          hostToken={screen.hostToken}
          onExit={leaveHome}
        />
      )
    case 'tour':
      return (
        <TourHub
          tour={tour}
          bankroll={profile.bankroll}
          onPlay={(cityId) => {
            const city = cityById(cityId)
            if (city) handlePlayCity(city)
          }}
          onBack={goLobby}
        />
      )
    case 'game':
      return (
        <TableGuard onBroken={handleBrokenTable}>
          <GameScreen
            config={screen.config}
            entry={screen.entry}
            saved={screen.saved}
            onTableExit={handleTableExit}
            onTournamentExit={handleTournamentExit}
          />
        </TableGuard>
      )
    case 'results':
      return (
        <TournamentResults outcome={screen.outcome} onDone={() => setScreen({ kind: 'tour' })} />
      )
    case 'your-play':
      return <YourPlay profile={profile} onBack={goLobby} />
    case 'settings':
      return <SettingsScreen onStartOver={handleStartOver} onBack={goLobby} />
  }
}

/** Where you are, for the top of the table. */
function placeOf(entry: GameEntry): string {
  if (entry.mode === 'quick') return 'Quick play'
  if (entry.mode === 'cash') return 'Cash game'
  return cityById(entry.cityId)?.city ?? 'World Tour'
}

/** A single-table tournament's table settings, opening at its first blind level. */
function tournamentConfig(structure: TournamentStructure, fieldSize: number): GameConfigOptions {
  const opening = blindLevel(structure, 1)
  return {
    playerCount: fieldSize,
    humanCount: 1,
    startingStack: structure.startingStack,
    smallBlind: opening.smallBlind,
    bigBlind: opening.bigBlind,
    ante: opening.ante,
    showHandOdds: false,
    tournament: { structure },
  }
}

export default App

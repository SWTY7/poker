import type { RoomInfo } from '../home/socket'
import { loadNearbyRoom, nearbySupported } from '../home/p2p'
import { NEARBY_LINE } from './home/nearby-copy'
import { LinkRow, Page } from './parts'

interface HomeGameProps {
  /** The room this phone was hosting, if any, and what the server says about it (null until it answers). */
  savedRoom: string | null
  savedRoomStatus: RoomInfo | null
  onHost: () => void
  onResume: () => void
  onJoin: () => void
  onNearby: () => void
  onResumeNearby: () => void
  onBack: () => void
}

/** Host, join, or go back to the table you left. */
export function HomeGame({ savedRoom, savedRoomStatus, onHost, onResume, onJoin, onNearby, onResumeNearby, onBack }: HomeGameProps) {
  const nearby = nearbySupported()
  const nearbySaved = nearby && loadNearbyRoom() !== null
  // A room the server no longer has (it closes after a long quiet) can't be reopened.
  const gone = savedRoom !== null && savedRoomStatus?.exists === false
  const canReopen = savedRoom !== null && !gone
  return (
    <Page
      title="Home game"
      onBack={onBack}
      action={
        canReopen ? (
          <button type="button" className="btn-go" onClick={onResume}>
            Reopen room {savedRoom}
          </button>
        ) : (
          <button type="button" className="btn-go" onClick={onHost}>
            Host a game
          </button>
        )
      }
    >
      <p className="lede">Friends at one table, each on their own phone. Use real cards, or let the phones deal.</p>
      {gone && <p className="lede">Room {savedRoom} has closed.</p>}
      {canReopen && savedRoomStatus && (
        <p className="lede">
          {savedRoomStatus.players} {savedRoomStatus.players === 1 ? 'player is' : 'players are'} seated in room {savedRoom}. They
          reconnect by themselves.
        </p>
      )}
      <LinkRow label="Join a game" note="With the host’s four-digit code" onClick={onJoin} />
      {canReopen && <LinkRow label="Host a new game" onClick={onHost} />}
      {nearbySaved && <LinkRow label="Reopen nearby table" note="Players scan a new code to reconnect" onClick={onResumeNearby} />}
      {nearby && <LinkRow label="Play without internet" note={NEARBY_LINE.replace('Play without internet. ', '')} onClick={onNearby} />}
    </Page>
  )
}

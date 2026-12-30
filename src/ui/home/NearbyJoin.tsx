import { useEffect, useRef, useState } from 'react'
import { allowCamera, groupCode, P2P_MESSAGES, qrScanSupported, startNearbyGuest, type NearbyGuest } from '../../home/p2p'
import { loadMe, saveMe } from '../../home/saved'
import { Page } from '../parts'
import { HomeTable } from './HomeTable'
import { CodeBox } from './Invites'
import { NearbyScan } from './NearbyScan'
import { QrCode } from './QrCode'
import { nearbyMessage, TRUST_NOTICE } from './nearby-copy'
import { useRoom } from './useHomeRoom'
import { useWakeLock, WAKE_LOCK_NOTE } from './useWakeLock'

type Stage = { kind: 'form'; lost: boolean } | { kind: 'session'; guest: NearbyGuest; reply: string; name: string; offer: string }

/** Joining a nearby table: the host's code in, a reply code out, then the table. */
export function NearbyJoin({ initialName, onBack }: { initialName: string; onBack: () => void }) {
  const [stage, setStage] = useState<Stage>({ kind: 'form', lost: false })
  const [name, setName] = useState(initialName)
  const guestRef = useRef<NearbyGuest | null>(null)

  useEffect(
    () => () => {
      guestRef.current?.close()
      guestRef.current = null
    },
    [],
  )

  /** Starts a fresh guest for the host's code; resolves to a message if it didn't work. */
  const connect = async (code: string): Promise<string | null> => {
    guestRef.current?.close()
    const guest = startNearbyGuest()
    guestRef.current = guest
    try {
      const reply = await guest.answer(code)
      if (guestRef.current !== guest) return null
      saveMe({ ...loadMe(), name: name.trim() })
      setStage({ kind: 'session', guest, reply, name: name.trim(), offer: code })
      return null
    } catch (error) {
      if (guestRef.current !== guest) return null
      guest.close()
      guestRef.current = null
      return nearbyMessage(error)
    }
  }

  if (stage.kind === 'session') {
    return (
      <GuestSession
        key={stage.reply}
        guest={stage.guest}
        reply={stage.reply}
        name={stage.name}
        onAllowCamera={async () => {
          await allowCamera()
          // Same host code, a new reply that can carry real addresses now. If it fails, the first reply stays.
          const first = stage.guest
          const next = startNearbyGuest()
          try {
            const reply = await next.answer(stage.offer)
            if (guestRef.current !== first) {
              next.close()
              return
            }
            first.close()
            guestRef.current = next
            setStage({ kind: 'session', guest: next, reply, name: stage.name, offer: stage.offer })
          } catch {
            next.close()
          }
        }}
        onRejoin={() => {
          guestRef.current?.close()
          guestRef.current = null
          setStage({ kind: 'form', lost: true })
        }}
        onExit={onBack}
      />
    )
  }
  return <JoinForm name={name} onName={setName} lost={stage.lost} onConnect={connect} onBack={onBack} />
}

function JoinForm({
  name,
  onName,
  lost,
  onConnect,
  onBack,
}: {
  name: string
  onName: (name: string) => void
  lost: boolean
  onConnect: (code: string) => Promise<string | null>
  onBack: () => void
}) {
  const [text, setText] = useState('')
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const canScan = qrScanSupported()
  const ready = name.trim() !== '' && !busy

  // The scan loop calls back every 200 ms until the camera stops; only the first code counts.
  const working = useRef(false)
  const submit = async (code: string) => {
    if (working.current) return
    working.current = true
    setScanning(false)
    setBusy(true)
    try {
      setProblem(await onConnect(code))
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return (
    <Page
      title="Join nearby"
      onBack={onBack}
      action={
        <button type="button" className="btn-go" disabled={!ready || text.trim() === ''} onClick={() => void submit(text)}>
          {busy ? 'Making your reply…' : 'Continue'}
        </button>
      }
    >
      <p className="lede">Join the host’s hotspot first, then get their code.</p>
      {lost && (
        <p className="problem" role="alert">
          {P2P_MESSAGES.hostLost}
        </p>
      )}
      <label className="labelled">
        <span>Your name</span>
        <input className="input" value={name} maxLength={16} autoComplete="given-name" onChange={(e) => onName(e.target.value)} />
      </label>

      {scanning ? (
        <NearbyScan onCode={(code) => void submit(code)} onCancel={() => setScanning(false)} />
      ) : (
        canScan && (
          <button type="button" className="btn" disabled={!ready} onClick={() => setScanning(true)}>
            Scan the host’s code
          </button>
        )
      )}

      <label className="labelled">
        <span>{canScan ? 'Or type the host’s code' : 'The host’s code'}</span>
        <CodeBox value={text} onChange={setText} label="The host’s code" placeholder="P1H…" />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <p className="muted note">{TRUST_NOTICE}</p>
    </Page>
  )
}

function GuestSession({
  guest,
  reply,
  name,
  onAllowCamera,
  onRejoin,
  onExit,
}: {
  guest: NearbyGuest
  reply: string
  name: string
  onAllowCamera: () => Promise<void>
  onRejoin: () => void
  onExit: () => void
}) {
  const me = loadMe()
  const [asking, setAsking] = useState(false)
  const room = useRoom(reply, me.playerId, me.seatKey, name, undefined, guest.connector)
  const wake = useWakeLock()

  if (room.status === 'closed') {
    return (
      <Page
        title="The table went quiet"
        onBack={onExit}
        action={
          <button type="button" className="btn-go" onClick={onRejoin}>
            Rejoin
          </button>
        }
      >
        <p className="lede">{room.detail ?? P2P_MESSAGES.hostLost}</p>
      </Page>
    )
  }

  if (!room.view) {
    return (
      <Page title="Your reply" onBack={onExit}>
        <ReplyPanel
          reply={reply}
          mdnsOnly={guest.mdnsOnly}
          busy={asking}
          onAllowCamera={() => {
            setAsking(true)
            void onAllowCamera().finally(() => setAsking(false))
          }}
        />
        {wake.missing && <p className="muted note">{WAKE_LOCK_NOTE}</p>}
      </Page>
    )
  }

  return (
    <HomeTable
      view={room.view}
      status={room.status}
      detail={room.detail}
      error={room.error}
      onClearError={room.clearError}
      myId={room.view.you.playerId}
      isHost={false}
      code={null}
      send={room.send}
      notice={wake.missing ? WAKE_LOCK_NOTE : null}
      onLeave={() => {
        room.close()
        guest.close()
        onExit()
      }}
    />
  )
}

/** The guest's answer, for the host to scan or type. */
export function ReplyPanel({
  reply,
  mdnsOnly = false,
  busy = false,
  onAllowCamera,
}: {
  reply: string
  mdnsOnly?: boolean
  busy?: boolean
  onAllowCamera?: () => void
}) {
  return (
    <div className="invite">
      <p className="muted">Show this to the host. The table opens by itself.</p>
      <QrCode text={reply} label="Your reply code for the host to scan" />
      <p className="code" aria-label="Reply code to type">
        {groupCode(reply)}
      </p>
      {mdnsOnly && onAllowCamera && (
        <div className="invite-hint">
          <p className="muted">{P2P_MESSAGES.mdnsOnly}</p>
          <button type="button" className="btn" disabled={busy} onClick={onAllowCamera}>
            Allow camera
          </button>
        </div>
      )}
    </div>
  )
}

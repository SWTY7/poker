import { useState } from 'react'
import { CODE_INPUT_MAX, groupCode, P2P_MESSAGES, qrScanSupported, type Invite } from '../../home/p2p'
import { QrCode } from './QrCode'
import { NearbyScan } from './NearbyScan'
import { HOST_CODE_HINT, inviteStatusText } from './nearby-copy'

interface InviteProps {
  /** The code on show: the newest invite nobody has answered yet. */
  invite: Invite | null
  /** Every invite, for the status lines. */
  invites: Invite[]
  busy: boolean
  problem: string | null
  onNew: () => void
  /** The reply code, scanned or typed. */
  onReply: (code: string) => void
  /** Asks for camera permission, so this phone shows a real address instead of a `.local` name. */
  onAllowCamera: () => void
}

/** A long code to type in, by whoever can't scan it. */
export function CodeBox({ value, onChange, label, placeholder }: { value: string; onChange: (text: string) => void; label: string; placeholder?: string }) {
  return (
    <textarea
      className="input input-long"
      value={value}
      rows={4}
      maxLength={CODE_INPUT_MAX}
      autoCapitalize="characters"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/** "Add a player": the host's code to scan or type, and a place to put the reply back. */
export function Invites({ invite, invites, busy, problem, onNew, onReply, onAllowCamera }: InviteProps) {
  const [mode, setMode] = useState<'none' | 'type' | 'scan'>('none')
  const [text, setText] = useState('')
  const canScan = qrScanSupported()

  return (
    <div className="invite">
      {invite ? (
        <>
          <p className="muted">{HOST_CODE_HINT}</p>
          <QrCode text={invite.code} label="Code for the next player to scan" />
          <p className="code" aria-label="Code to type">
            {groupCode(invite.code)}
          </p>

          {invite.mdnsOnly && (
            <div className="invite-hint">
              <p className="muted">{P2P_MESSAGES.mdnsOnly}</p>
              <button type="button" className="btn" disabled={busy} onClick={onAllowCamera}>
                Allow camera
              </button>
            </div>
          )}

          <h3>Then get their reply</h3>
          {mode === 'scan' ? (
            <NearbyScan
              onCode={(code) => {
                setMode('none')
                onReply(code)
              }}
              onCancel={() => setMode('none')}
            />
          ) : (
            <div className="btn-row">
              {canScan && (
                <button type="button" className="btn-go" disabled={busy} onClick={() => setMode('scan')}>
                  Scan their reply
                </button>
              )}
              {mode !== 'type' && (
                <button type="button" className="btn" disabled={busy} onClick={() => setMode('type')}>
                  Type their reply
                </button>
              )}
            </div>
          )}

          {mode === 'type' && (
            <>
              <CodeBox value={text} onChange={setText} label="Their reply code" placeholder="Their reply code" />
              <button
                type="button"
                className="btn-go"
                disabled={busy || text.trim() === ''}
                onClick={() => {
                  onReply(text)
                  setText('')
                  setMode('none')
                }}
              >
                Connect
              </button>
            </>
          )}
        </>
      ) : (
        <button type="button" className="btn-go" disabled={busy} onClick={onNew}>
          {busy ? 'Making a code…' : 'Make a code'}
        </button>
      )}

      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      {invites.length > 0 && (
        <ul>
          {invites.map((item, i) => (
            <li key={item.id} className="row">
              <span className="row-main">
                Invite {i + 1}
                <small>{inviteStatusText(item)}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

import { useState } from 'react'
import { loadMode, LOOKS, MODES, setLook, setMode, useLook, type ModeChoice } from '../game/settings'
import { readEnum, writeString } from '../utils/storage'
import { Choice, Field, LinkRow, Page } from './parts'
import { Sheet } from './Sheet'

const SPEEDS = ['slow', 'normal', 'fast'] as const

export function SettingsScreen({ onResetProfile, onBack }: { onResetProfile: () => void; onBack: () => void }) {
  const look = useLook()
  const [mode, setModeState] = useState<ModeChoice>(loadMode)
  const [speed, setSpeed] = useState(() => readEnum('poker.speed', SPEEDS, 'normal'))
  const [resetting, setResetting] = useState(false)

  return (
    <Page title="Settings" onBack={onBack}>
      <Field label="Look">
        <Choice label="Look" value={look} options={LOOKS} onChange={setLook} />
      </Field>
      {look === 'quiet' && (
        <Field label="Appearance">
          <Choice
            label="Appearance"
            value={mode}
            options={MODES}
            onChange={(next) => {
              setMode(next)
              setModeState(next)
            }}
          />
        </Field>
      )}
      <Field label="Table speed">
        <Choice
          label="Table speed"
          value={speed}
          options={SPEEDS.map((s) => ({ id: s, name: s[0].toUpperCase() + s.slice(1) }))}
          onChange={(next) => {
            writeString('poker.speed', next)
            setSpeed(next)
          }}
        />
      </Field>
      <LinkRow label="Start over" note="Back to a fresh bankroll and record" onClick={() => setResetting(true)} />
      <p className="muted page-note">Everything is kept on this device only.</p>
      {resetting && (
        <Sheet
          title="Start over?"
          onClose={() => setResetting(false)}
          closeLabel="Cancel"
          actions={
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                onResetProfile()
                setResetting(false)
              }}
            >
              Start over
            </button>
          }
        >
          <p>
            This wipes your bankroll and your record of games. Your World Tour cities, what you know about the other players, and
            your hand history stay.
          </p>
        </Sheet>
      )}
    </Page>
  )
}

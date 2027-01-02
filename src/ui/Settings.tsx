import { useState } from 'react'
import { loadMode, MODES, setMode, type ModeChoice } from '../game/settings'
import { readEnum, writeString } from '../utils/storage'
import { Choice, Field, LinkRow, Page } from './parts'
import { Sheet } from './Sheet'

const SPEEDS = ['slow', 'normal', 'fast'] as const

export function SettingsScreen({ onStartOver, onBack }: { onStartOver: () => void; onBack: () => void }) {
  const [mode, setModeState] = useState<ModeChoice>(loadMode)
  const [speed, setSpeed] = useState(() => readEnum('poker.speed', SPEEDS, 'normal'))
  const [resetting, setResetting] = useState(false)

  return (
    <Page title="Settings" onBack={onBack}>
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
      <LinkRow label="Start over" note="Everything back to the first day" onClick={() => setResetting(true)} />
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
              onClick={onStartOver}
            >
              Start over
            </button>
          }
        >
          <p>
            This wipes your bankroll, your record, your World Tour cities, your hand history, and what you and the other players
            know about each other. Your settings stay.
          </p>
        </Sheet>
      )}
    </Page>
  )
}

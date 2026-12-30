import { useState } from 'react'
import { isRoomCode } from '../../home/room'
import { DEFAULT_LEVEL_MINUTES, LEVEL_MINUTE_OPTIONS, type CardMode, type HomeConfig } from '../../home/table'
import { ChevronDown, Choice, Field, Page, Toggle } from '../parts'
import { TRUST_NOTICE } from './nearby-copy'

export interface HostSetup {
  config: HomeConfig
  /** The host's own name, if the host plays too; null to only deal. */
  hostName: string | null
  cards: CardMode
}

interface HostEntryProps {
  initialName: string
  /** Opens the room; resolves to a message to show if it couldn't. */
  onOpen: (setup: HostSetup) => Promise<string | null>
  onBack: () => void
  /** A table on this phone with no internet: no room server, no room number. */
  nearby?: boolean
}

interface JoinEntryProps {
  initialName: string
  /** A room number from the link that brought you here; empty when you came from the start screen. */
  initialCode: string
  /** The room you joined last time, shown faintly in the box until you type. */
  lastCode?: string
  onJoin: (code: string, name: string) => void
  onBack: () => void
}

const DEFAULT: HomeConfig = { startingStack: 1000, smallBlind: 5, bigBlind: 10, ante: 0, levelMinutes: 0 }

const digits = (text: string) => Number(text.replace(/\D/g, '')) || 0

function NumberField({ label, note, value, onChange }: { label: string; note?: string; value: number; onChange: (n: number) => void }) {
  return (
    <Field label={label} note={note}>
      <input
        className="input input-number"
        aria-label={label}
        inputMode="numeric"
        maxLength={7}
        value={value || ''}
        placeholder="0"
        onChange={(e) => onChange(digits(e.target.value))}
      />
    </Field>
  )
}

/** The stakes: set when a table opens, and changed by the host between hands. */
export function Stakes({
  config,
  onChange,
  stackLabel = 'Everyone starts with',
}: {
  config: HomeConfig
  onChange: (config: HomeConfig) => void
  stackLabel?: string
}) {
  return (
    <>
      <NumberField label={stackLabel} value={config.startingStack} onChange={(startingStack) => onChange({ ...config, startingStack })} />
      <NumberField label="Small blind" value={config.smallBlind} onChange={(smallBlind) => onChange({ ...config, smallBlind })} />
      <NumberField label="Big blind" value={config.bigBlind} onChange={(bigBlind) => onChange({ ...config, bigBlind })} />
      <NumberField label="Ante" note="Paid by everyone, every hand" value={config.ante} onChange={(ante) => onChange({ ...config, ante })} />
      <Toggle
        label="Rising blinds"
        note={config.levelMinutes ? 'Each level is about half as much again' : 'The blinds stay the same'}
        on={!!config.levelMinutes}
        onChange={(on) => onChange({ ...config, levelMinutes: on ? DEFAULT_LEVEL_MINUTES : 0 })}
      />
      {!!config.levelMinutes && (
        <Field label="Minutes a level">
          <Choice
            label="Minutes a level"
            value={config.levelMinutes}
            options={LEVEL_MINUTE_OPTIONS.map((m) => ({ id: m as number, name: String(m) }))}
            onChange={(levelMinutes) => onChange({ ...config, levelMinutes })}
          />
        </Field>
      )}
    </>
  )
}

const validStakes = (c: HomeConfig) => c.smallBlind > 0 && c.bigBlind >= c.smallBlind && c.startingStack > c.bigBlind

function NameInput({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <label className="labelled">
      <span>Your name</span>
      <input className="input" value={value} maxLength={16} autoComplete="given-name" onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** Opening a room: who deals, your name, and the stakes behind one more press. */
export function HostEntry({ initialName, onOpen, onBack, nearby = false }: HostEntryProps) {
  const [config, setConfig] = useState<HomeConfig>(DEFAULT)
  const [plays, setPlays] = useState(true)
  const [name, setName] = useState(initialName)
  const [cards, setCards] = useState<CardMode>('real')
  const [more, setMore] = useState(false)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const valid = !opening && validStakes(config) && (!plays || name.trim() !== '')
  const missing = !validStakes(config) ? 'Check the stakes' : plays && name.trim() === '' ? 'Enter your name first' : null

  return (
    <Page
      title={nearby ? 'Host nearby' : 'Host a game'}
      onBack={onBack}
      action={
        <button
          type="button"
          className="btn-go"
          disabled={!valid}
          onClick={async () => {
            setOpening(true)
            setProblem(await onOpen({ config, hostName: plays ? name.trim() : null, cards }))
            setOpening(false)
          }}
        >
          {opening ? 'Opening…' : (missing ?? (nearby ? 'Open the table' : 'Open the room'))}
        </button>
      }
    >
      {nearby && <p className="lede">No internet needed. This phone runs the table.</p>}
      <Choice
        label="Cards"
        className="wide-choice"
        value={cards}
        options={[
          { id: 'real', name: 'Real cards' },
          { id: 'online', name: 'On-screen cards' },
        ]}
        onChange={setCards}
      />
      <p className="lede choice-note">
        {cards === 'real'
          ? 'You deal a real deck and say who won. The phones keep the chips.'
          : 'The app deals. Everyone sees only their own two cards, on their own phone.'}
      </p>
      <Toggle label="I’m playing too" note={plays ? undefined : 'You only deal'} on={plays} onChange={setPlays} />
      {plays && <NameInput value={name} onChange={setName} />}
      <button type="button" className="row setup-more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        <span className="row-main">
          Stakes
          <small className="num">
            {config.startingStack.toLocaleString('en-US')} chips, blinds {config.smallBlind}/{config.bigBlind}
            {config.levelMinutes ? ', rising' : ''}
          </small>
        </span>
        <ChevronDown />
      </button>
      {more && <Stakes config={config} onChange={setConfig} />}
      {nearby && <p className="muted note">{TRUST_NOTICE}</p>}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </Page>
  )
}

/** Joining a room: its number, and your name at the table. */
export function JoinEntry({ initialName, initialCode, lastCode = '', onJoin, onBack }: JoinEntryProps) {
  const [code, setCode] = useState(initialCode)
  const [name, setName] = useState(initialName)
  const valid = isRoomCode(code) && name.trim() !== ''

  return (
    <Page
      title="Join a game"
      onBack={onBack}
      action={
        <button type="button" className="btn-go" disabled={!valid} onClick={() => onJoin(code, name.trim())}>
          {isRoomCode(code) && name.trim() === '' ? 'Enter your name first' : 'Join'}
        </button>
      }
    >
      <label className="labelled">
        <span>The host’s room number</span>
        <input
          className="input input-code num"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder={lastCode || '1234'}
        />
      </label>
      <NameInput value={name} onChange={setName} />
    </Page>
  )
}

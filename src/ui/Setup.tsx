import { useState } from 'react'
import type { GameConfigOptions } from './useHoldemGame'
import { loadTableStrength, saveTableStrength, type TableStrength } from '../game/table-strength'
import { readJSON, writeJSON } from '../utils/storage'
import { ChevronDown, Choice, Field, money, Page, Stepper, Toggle } from './parts'

interface SetupProps {
  onStart: (options: GameConfigOptions) => void
  /** What the buy-in comes out of. Stacks above it are shown but can't be picked. */
  bankroll?: number
  onBack: () => void
  /**
   * `quick` has the same settings, but the stack is only how deep you play,
   * and its last setup is saved apart from the cash game's.
   */
  variant?: 'cash' | 'quick'
}

const MIN_PLAYERS = 2
const MAX_PLAYERS = 10
const STACKS = [100, 500, 1000, 2500, 5000]
const BLINDS = [
  { smallBlind: 1, bigBlind: 2 },
  { smallBlind: 5, bigBlind: 10 },
  { smallBlind: 10, bigBlind: 20 },
  { smallBlind: 25, bigBlind: 50 },
  { smallBlind: 100, bigBlind: 200 },
]
const ANTES = [0, 1, 5, 25]
const STRENGTHS: { id: TableStrength; name: string }[] = [
  { id: 'easy', name: 'Easy' },
  { id: 'hard', name: 'Hard' },
]

/** How many hands quick play's blinds stay at a level when they rise. */
const HANDS_PER_LEVEL = 6

const DEFAULT_CONFIG: GameConfigOptions = {
  playerCount: 6,
  humanCount: 1,
  startingStack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  ante: 0,
  showHandOdds: false,
  handReview: true,
  hints: false,
}

/** Quick play is played until someone has all the chips, so it starts shallower and the blinds rise. */
const QUICK_DEFAULT: GameConfigOptions = { ...DEFAULT_CONFIG, smallBlind: 10, bigBlind: 20, handsPerLevel: HANDS_PER_LEVEL }

const STORAGE_KEY = { cash: 'poker.lastConfig', quick: 'poker.quickConfig' } as const

/** Before a cash game or quick play. The last setup is kept, so most times this is one press. */
export function Setup({ onStart, bankroll, onBack, variant = 'cash' }: SetupProps) {
  const quick = variant === 'quick'
  const [more, setMore] = useState(false)
  const [config, setConfig] = useState<GameConfigOptions>(() => {
    // Merged over the defaults: an old save may lack newer fields.
    const merged = { ...(quick ? QUICK_DEFAULT : DEFAULT_CONFIG), ...readJSON<Partial<GameConfigOptions>>(STORAGE_KEY[variant], {}) }
    // A stack you can no longer pay for falls back to the largest you can.
    if (bankroll !== undefined && merged.startingStack > bankroll) {
      const affordable = [...STACKS].reverse().find((stack) => stack <= bankroll)
      if (affordable) merged.startingStack = affordable
    }
    return merged
  })
  /** One choice for both kinds of table, saved apart from either setup. */
  const [strength, setStrength] = useState(loadTableStrength)
  const change = (patch: Partial<GameConfigOptions>) => setConfig((c) => ({ ...c, ...patch }))

  const affordable = bankroll === undefined || config.startingStack <= bankroll
  const solo = config.humanCount === 1
  const depth = Math.floor(config.startingStack / config.bigBlind)

  const start = () => {
    if (!affordable) return
    writeJSON(STORAGE_KEY[variant], config)
    // Hand review and hints are quick play's, and solo only: with several
    // people nobody's history is kept, and a hint would show on everyone's turn.
    onStart({ ...config, strength, ...(quick && solo ? {} : { handReview: false, hints: false }) })
  }

  return (
    <Page
      title={quick ? 'Quick play' : 'Cash game'}
      onBack={onBack}
      end={bankroll !== undefined ? money(bankroll) : undefined}
      action={
        <button type="button" className="btn-go" onClick={start} disabled={!affordable}>
          {!affordable ? 'Not enough money' : quick ? 'Deal' : `Buy in for ${money(config.startingStack)}`}
        </button>
      }
    >
      <p className="lede">
        {quick
          ? 'Nothing here touches your money.'
          : affordable
            ? 'Leave whenever you like and take your chips with you.'
            : `The smallest buy-in is ${money(STACKS[0])}. There is a new daily stake each day on the start screen.`}
      </p>
      <Field label="Players">
        <Stepper
          label="Players"
          value={config.playerCount}
          min={MIN_PLAYERS}
          max={MAX_PLAYERS}
          onChange={(playerCount) => change({ playerCount, humanCount: Math.min(config.humanCount, playerCount) })}
        />
      </Field>
      <Field label="Opponents" note={strength === 'easy' ? 'They make beginner mistakes' : 'They play their best'}>
        <Choice
          label="Opponents"
          value={strength}
          options={STRENGTHS}
          onChange={(next) => {
            setStrength(next)
            saveTableStrength(next)
          }}
        />
      </Field>
      <Field label={quick ? 'Chips' : 'Buy-in'}>
        <Choice
          label={quick ? 'Chips' : 'Buy-in'}
          value={config.startingStack}
          options={STACKS.map((n) => ({ id: n, name: n.toLocaleString('en-US'), disabled: bankroll !== undefined && n > bankroll }))}
          onChange={(startingStack) => change({ startingStack })}
        />
      </Field>
      <Field label="Blinds" note={depth > 0 ? `You start with ${depth} big blinds` : undefined}>
        <Choice
          label="Blinds"
          value={config.bigBlind}
          options={BLINDS.map((b) => ({ id: b.bigBlind, name: `${b.smallBlind}/${b.bigBlind}` }))}
          onChange={(big) => change(BLINDS.find((b) => b.bigBlind === big)!)}
        />
      </Field>
      {quick && (
        <Toggle
          label="Rising blinds"
          note={config.handsPerLevel ? `Up by about half every ${config.handsPerLevel} hands` : 'The blinds stay the same'}
          on={!!config.handsPerLevel}
          onChange={(on) => change({ handsPerLevel: on ? HANDS_PER_LEVEL : 0 })}
        />
      )}
      <button type="button" className="row setup-more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        <span className="row-main">More</span>
        <ChevronDown />
      </button>
      {more && (
        <>
          <Field label="People" note={solo ? 'Just you, against the bots' : 'You pass this device around'}>
            <Stepper
              label="People"
              value={config.humanCount}
              min={1}
              max={config.playerCount}
              onChange={(humanCount) => change({ humanCount })}
            />
          </Field>
          <Field label="Ante" note="Paid by everyone, every hand">
            <Choice
              label="Ante"
              value={config.ante}
              options={ANTES.map((n) => ({ id: n, name: n === 0 ? 'None' : String(n) }))}
              onChange={(ante) => change({ ante })}
            />
          </Field>
          <Toggle
            label="Odds"
            note="See how often your hand gets better"
            on={config.showHandOdds}
            onChange={(showHandOdds) => change({ showHandOdds })}
          />
          {quick && (
            <>
              <Toggle
                label="Hand review"
                note={solo ? 'Look back at how you played the last hand' : 'Only when you play alone'}
                on={solo && !!config.handReview}
                disabled={!solo}
                onChange={(handReview) => change({ handReview })}
              />
              <Toggle
                label="Hints"
                note={solo ? 'Ask for advice on your turn' : 'Only when you play alone'}
                on={solo && !!config.hints}
                disabled={!solo}
                onChange={(hints) => change({ hints })}
              />
            </>
          )}
        </>
      )}
    </Page>
  )
}

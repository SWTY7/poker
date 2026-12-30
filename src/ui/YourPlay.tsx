import { useMemo, useState } from 'react'
import type { Profile } from '../game/profile'
import { clearReview, exportReview, loadReview, type ActionKind, type HandRecord } from '../review/log'
import { styleProfile, BIG_LOSS_BB, TILT_WINDOW, type Stat } from '../review/style'
import { findLeaks } from '../review/leaks'
import { ordinal } from '../utils/format'
import { Choice, LinkRow, money, Page, signed } from './parts'
import { Sheet } from './Sheet'

const KIND_WORDS: Record<ActionKind, string> = { fold: 'fold', passive: 'check or call', aggressive: 'bet or raise' }

/** A stat as a percentage, or a dash with nothing to measure it over. */
function percent(stat: Stat): string {
  return stat.rate === null ? '–' : `${Math.round(stat.rate * 100)}%`
}

/** "check or call" → "checks or calls". */
function pluralVerb(words: string): string {
  return words
    .split(' ')
    .map((w) => (w === 'or' ? w : `${w}s`))
    .join(' ')
}

/** Your results, and your style from your own hands. Every number shows what it was measured over. */
export function YourPlay({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const [hands, setHands] = useState<HandRecord[]>(() => loadReview().hands)
  const [tab, setTab] = useState<'results' | 'style'>('results')
  const [scope, setScope] = useState<'all' | 'last'>('all')
  const [clearing, setClearing] = useState(false)

  return (
    <Page title="Your play" onBack={onBack}>
      <Choice
        label="What to show"
        className="wide-choice"
        value={tab}
        options={[
          { id: 'results', name: 'Results' },
          { id: 'style', name: 'Style' },
        ]}
        onChange={setTab}
      />
      {tab === 'results' ? (
        <Results profile={profile} />
      ) : hands.length === 0 ? (
        <p className="lede page-note">
          No hands yet. Every hand you play alone against the bots for money is kept here, on this device only.
        </p>
      ) : (
        <>
          <Style hands={hands} scope={scope} onScope={setScope} />
          <h2>Your hands</h2>
          <LinkRow label="Download" note="Every hand, as a JSON file" onClick={download} />
          <LinkRow label="Delete" note="Remove every hand from this device" onClick={() => setClearing(true)} />
        </>
      )}
      {clearing && (
        <Sheet
          title="Delete every hand?"
          onClose={() => setClearing(false)}
          closeLabel="Cancel"
          actions={
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                clearReview()
                setHands([])
                setClearing(false)
              }}
            >
              Delete
            </button>
          }
        >
          <p>Your style is worked out from these hands, so it starts again too. Your money and results stay.</p>
        </Sheet>
      )}
    </Page>
  )
}

function download() {
  const blob = new Blob([exportReview()], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `poker-hands-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(url)
}

function Results({ profile }: { profile: Profile }) {
  const { lifetime, history } = profile
  const recent = history.slice(-5).reverse()
  const facts: [string, string][] = [
    ['Hands', lifetime.handsPlayed.toLocaleString('en-US')],
    ['Games', lifetime.gamesPlayed.toLocaleString('en-US')],
    ['Biggest pot', money(lifetime.biggestPot)],
    ['Best finish', lifetime.bestFinish === null ? '–' : ordinal(lifetime.bestFinish)],
  ]
  return (
    <>
      <p className="big-number num">{money(profile.bankroll)}</p>
      <p className="muted">Your bankroll</p>
      <dl className="stats num">
        {facts.map(([name, value]) => (
          <div key={name} className="row">
            <dt className="row-main">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {recent.length > 0 && (
        <>
          <h2>Last games</h2>
          <ul className="num">
            {recent.map((entry) => (
              <li key={entry.at} className="row">
                <span className="row-main">
                  {entry.mode === 'tournament' ? 'World Tour' : 'Cash game'}
                  {entry.mode === 'tournament' && (
                    <small>
                      {ordinal(entry.finish ?? 0)} of {entry.field}
                    </small>
                  )}
                </span>
                <span className={entry.result > 0 ? 'up' : ''}>{signed(entry.result)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function Style({ hands, scope, onScope }: { hands: HandRecord[]; scope: 'all' | 'last'; onScope: (scope: 'all' | 'last') => void }) {
  const last = hands[hands.length - 1].session
  const shown = useMemo(() => (scope === 'last' && last ? hands.filter((h) => h.session === last) : hands), [hands, scope, last])
  const style = useMemo(() => styleProfile(shown), [shown])
  const leaks = useMemo(() => findLeaks(shown), [shown])
  const { tilt } = style

  const stats: { name: string; note: string; value: string }[] = [
    { name: 'Hands you play', value: percent(style.vpip), note: `VPIP, ${style.vpip.count} of ${style.vpip.of} hands` },
    { name: 'Hands you raise first', value: percent(style.pfr), note: `PFR, ${style.pfr.count} of ${style.pfr.of} hands` },
    { name: 'Raising a raise', value: percent(style.threeBet), note: `3-bet, ${style.threeBet.count} of ${style.threeBet.of} chances` },
    {
      name: 'Bets for each call',
      value: style.aggressionFactor.value === null ? '–' : style.aggressionFactor.value.toFixed(1),
      note: `Aggression, ${style.aggressionFactor.aggressive} bets, ${style.aggressionFactor.calls} calls`,
    },
    { name: 'Betting the flop after raising', value: percent(style.cbet), note: `C-bet, ${style.cbet.count} of ${style.cbet.of} chances` },
    { name: 'Folding to that bet', value: percent(style.foldToCbet), note: `Fold to c-bet, ${style.foldToCbet.count} of ${style.foldToCbet.of} faced` },
    { name: 'Staying to the showdown', value: percent(style.wtsd), note: `WTSD, ${style.wtsd.count} of ${style.wtsd.of} flops` },
    { name: 'Winning at the showdown', value: percent(style.wsd), note: `W$SD, ${style.wsd.count} of ${style.wsd.of} showdowns` },
  ]

  return (
    <>
      {style.bbPer100 !== null && (
        <>
          <p className="big-number num">
            {style.bbPer100 >= 0 ? '+' : '−'}
            {Math.abs(style.bbPer100).toFixed(1)}
          </p>
          <p className="muted num">
            Big blinds won per 100 hands, over {style.hands.toLocaleString('en-US')} {style.hands === 1 ? 'hand' : 'hands'}.
            {style.hands < 100 && ' Under 100 hands, these numbers still move a lot.'}
          </p>
        </>
      )}
      <Choice
        label="Which hands"
        className="wide-choice"
        value={scope}
        options={[
          { id: 'all', name: 'All hands' },
          { id: 'last', name: 'Last session' },
        ]}
        onChange={onScope}
      />
      <dl className="stats num">
        {stats.map((s) => (
          <div key={s.name} className="row">
            <dt className="row-main">
              {s.name}
              <small>{s.note}</small>
            </dt>
            <dd>{s.value}</dd>
          </div>
        ))}
      </dl>

      <h2>Leaks</h2>
      {leaks.covered === 0 ? (
        <p className="muted prose">
          None of these decisions could be compared with the solved strategy yet. It covers two-player pots, and the first round
          with more.
        </p>
      ) : (
        <>
          {leaks.leaks.length > 0 && (
            <ul>
              {leaks.leaks.map((leak) => (
                <li key={`${leak.spot}-${leak.did}`} className="row">
                  <span className="row-main">
                    {leak.spot}
                    <small>
                      You {KIND_WORDS[leak.did]}. The solved strategy mostly {pluralVerb(KIND_WORDS[leak.bookPrefers])}.
                    </small>
                  </span>
                  <span className="row-end num">
                    {leak.count} of {leak.of}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="muted prose num">
            {leaks.onBook} of {leaks.covered} decisions ({Math.round((leaks.onBook / leaks.covered) * 100)}%) were plays the solved
            strategy makes at least 10% of the time in that spot. A rare play once isn’t a mistake; a habit is.
            {leaks.oneOffs > 0 &&
              ` ${leaks.oneOffs} other unusual ${leaks.oneOffs === 1 ? 'play hasn’t' : 'plays haven’t'} been repeated in the same spot, so ${leaks.oneOffs === 1 ? 'it isn’t' : 'they aren’t'} listed.`}
          </p>
        </>
      )}

      <h2>After a big loss</h2>
      {tilt.bigLosses === 0 ? (
        <p className="muted prose">You haven’t lost a pot of {BIG_LOSS_BB} big blinds or more yet.</p>
      ) : tilt.after.vpip.of === 0 ? (
        <p className="muted prose">
          You have lost {tilt.bigLosses === 1 ? 'one pot' : `${tilt.bigLosses} pots`} of {BIG_LOSS_BB} big blinds or more, but haven’t
          played on straight after one yet.
        </p>
      ) : (
        <>
          <dl className="stats num">
            <div className="row">
              <dt className="row-main">
                Hands you play
                <small>Otherwise {percent(tilt.otherwise.vpip)}</small>
              </dt>
              <dd>{percent(tilt.after.vpip)}</dd>
            </div>
            <div className="row">
              <dt className="row-main">
                Hands you raise first
                <small>Otherwise {percent(tilt.otherwise.pfr)}</small>
              </dt>
              <dd>{percent(tilt.after.pfr)}</dd>
            </div>
          </dl>
          <p className="muted prose num">
            In the {TILT_WINDOW} hands after losing {BIG_LOSS_BB} big blinds or more: {tilt.bigLosses}{' '}
            {tilt.bigLosses === 1 ? 'time' : 'times'}, {tilt.after.vpip.of} hands.
          </p>
        </>
      )}
    </>
  )
}

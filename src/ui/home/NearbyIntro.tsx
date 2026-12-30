import { Page } from '../parts'
import { CHECKLIST, HOTSPOT_HELP, NEARBY_LINE, TRUST_NOTICE } from './nearby-copy'

/** Before hosting or joining without internet: what has to be true, and who to trust. */
export function NearbyIntro({ onHost, onJoin, onBack }: { onHost: () => void; onJoin: () => void; onBack: () => void }) {
  return (
    <Page
      title="Nearby"
      onBack={onBack}
      action={
        <>
          <button type="button" className="btn-go" onClick={onHost}>
            Host nearby
          </button>
          <button type="button" className="btn page-second" onClick={onJoin}>
            Join nearby
          </button>
        </>
      }
    >
      <p className="lede">{NEARBY_LINE}</p>
      <h2>Before you start</h2>
      <ol className="steps">
        {CHECKLIST.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
      <details className="log more">
        <summary>Which phone’s hotspot?</summary>
        {HOTSPOT_HELP.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </details>
      <p className="muted note">{TRUST_NOTICE}</p>
    </Page>
  )
}

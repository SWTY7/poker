import { useState } from 'react'
import { applyUpdate, useUpdateReady } from '../pwa/register'

/** Shows when a new version is waiting. "Later" hides it until the next visit. */
export function UpdateBanner() {
  const ready = useUpdateReady()
  const [dismissed, setDismissed] = useState(false)
  if (!ready || dismissed) return null
  return (
    <div className="update" role="status">
      <span>New version ready</span>
      <button type="button" className="pill" onClick={applyUpdate}>
        Reload
      </button>
      <button type="button" className="pill" onClick={() => setDismissed(true)}>
        Later
      </button>
    </div>
  )
}

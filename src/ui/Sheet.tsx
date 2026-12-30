import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** Goes back to the sheet this one was opened from. */
  onBack?: () => void
  /** Buttons that stay in reach below the scrolling part. */
  actions?: ReactNode
  closeLabel?: string
}

/**
 * Everything that waits until you ask for it opens here: a panel at the side
 * of a wide screen, a sheet from the bottom of a phone. Escape, the backdrop
 * and Close all shut it, Tab stays inside, and focus goes back where it was.
 */
export function Sheet({ title, onClose, children, onBack, actions, closeLabel = 'Close' }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      const el = panel.current
      if (!el) return
      // Only the top sheet answers when one is open over another.
      const open = document.querySelectorAll('.sheet')
      if (open[open.length - 1] !== el) return
      if (event.key === 'Escape') {
        event.stopPropagation()
        close.current()
      } else if (event.key === 'Tab') {
        const items = el.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex="0"]',
        )
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        const at = document.activeElement
        if (event.shiftKey && (at === first || at === el)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && at === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      before?.focus?.()
    }
  }, [])

  return createPortal(
    <div className="sheet-back" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panel}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-head">
          <h2>{title}</h2>
          {onBack && (
            <button type="button" className="pill" onClick={onBack}>
              Back
            </button>
          )}
          <button type="button" className="pill" onClick={onClose}>
            {closeLabel}
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {actions && <footer className="sheet-actions">{actions}</footer>}
      </div>
    </div>,
    document.body,
  )
}

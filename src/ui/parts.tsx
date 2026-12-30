import type { ReactNode } from 'react'

const line = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

export const ChevronRight = () => (
  <svg {...line} className="icon">
    <path d="M9 5l7 7-7 7" />
  </svg>
)
export const ChevronLeft = () => (
  <svg {...line} className="icon">
    <path d="M15 5l-7 7 7 7" />
  </svg>
)
export const ChevronDown = () => (
  <svg {...line} className="icon">
    <path d="M6 9.500l6 6 6-6" />
  </svg>
)
export const Lock = () => (
  <svg {...line} className="icon">
    <rect x="5" y="10.500" width="14" height="10" rx="2.500" />
    <path d="M8 10.500V7.500a4 4 0 0 1 8 0v3" />
  </svg>
)

/** Two or more choices side by side, one of them on. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  label: string
  value: T
  options: readonly { id: T; name: string; disabled?: boolean }[]
  onChange: (id: T) => void
  className?: string
}) {
  return (
    <div className={`choice ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          disabled={o.disabled}
          onClick={(event) => {
            // After a mouse or a finger, Enter belongs to the table again, not to this button.
            if (event.detail > 0) event.currentTarget.blur()
            onChange(o.id)
          }}
        >
          {o.name}
        </button>
      ))}
    </div>
  )
}

/** A setting that is on or off, with its name on the left. */
export function Toggle({
  label,
  note,
  on,
  onChange,
  disabled,
}: {
  label: string
  note?: string
  on: boolean
  onChange: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <button type="button" role="switch" aria-checked={on} className="row" disabled={disabled} onClick={() => onChange(!on)}>
      <span className="row-main">
        {label}
        {note && <small>{note}</small>}
      </span>
      <span className="toggle" aria-hidden="true" />
    </button>
  )
}

/** A line that opens something. */
export function LinkRow({
  label,
  note,
  end,
  onClick,
  disabled,
}: {
  label: ReactNode
  note?: ReactNode
  end?: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button type="button" className="row" onClick={onClick} disabled={disabled}>
      <span className="row-main">
        {label}
        {note && <small>{note}</small>}
      </span>
      {end && <span className="row-end">{end}</span>}
      <ChevronRight />
    </button>
  )
}

/** A line with a control that belongs to it. */
export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field-name">
        {label}
        {note && <small>{note}</small>}
      </span>
      {children}
    </div>
  )
}

/** A number picked with − and +, which reads better than a row of ten buttons. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}

/** The frame of every screen that isn't a table: a way back, a title, one column. */
export function Page({
  title,
  onBack,
  backLabel = 'Back',
  end,
  children,
  action,
  className = '',
}: {
  title: ReactNode
  onBack?: () => void
  backLabel?: string
  end?: ReactNode
  children: ReactNode
  /** The one thing to do here; stays in reach at the bottom. */
  action?: ReactNode
  className?: string
}) {
  return (
    <main className={`page ${className}`}>
      <div className="page-top">
        {onBack ? (
          <button type="button" className="pill pill-back" onClick={onBack}>
            <ChevronLeft />
            {backLabel}
          </button>
        ) : (
          <span />
        )}
        {end && <span className="muted num">{end}</span>}
      </div>
      <h1>{title}</h1>
      {children}
      {action && <div className="page-action">{action}</div>}
    </main>
  )
}

/** Dollars, with a true minus sign when it is a loss. */
export const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US')}`
/** Dollars won or lost. */
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US')}`

/** At the table everything is counted in chips, so the sign and nothing else. */
export const signedChips = (n: number) => signed(n).replace('$', '')

/** The review writes amounts as "$20"; next to a table of plain chips the sign goes. */
export const asChips = (text: string) => text.replace(/\$(?=\d)/g, '')

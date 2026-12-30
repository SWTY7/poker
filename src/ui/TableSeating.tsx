import type { RivalsData, SeatPlan } from '../game/rivals'
import { scoutingDetails } from '../game/rivals'
import { Face } from './Face'
import { Page } from './parts'
import { Split } from './Split'

interface TableSeatingProps {
  seats: SeatPlan[]
  rivals: RivalsData
  /** What you're sitting down to, e.g. "Lisbon". */
  title: string
  /** The money line under it. */
  detail: string
  /** The tour city, for its picture. */
  city?: string
  onSit: () => void
  onBack: () => void
}

/** What you remember of someone: your notes, or that you have none yet. */
function noteOn(seat: SeatPlan, rivals: RivalsData): string {
  if (seat.kind === 'walk-in') return 'Nobody here has seen them play.'
  const record = rivals.rivals[seat.rival.id]
  const note = scoutingDetails(seat.rival, record)
  if (note) return `${note.charAt(0).toUpperCase()}${note.slice(1)}.`
  return record && record.sessions > 0 ? 'You’ve met, but not long enough to say much.' : 'You haven’t met.'
}

/** Who is at the table, and what you remember of them, before you pay. */
export function TableSeating({ seats, rivals, title, detail, city, onSit, onBack }: TableSeatingProps) {
  return (
    <Split city={city}>
      <Page
        title={title}
        onBack={onBack}
        action={
          <button type="button" className="btn-go" onClick={onSit}>
            Take your seat
          </button>
        }
      >
        <p className="lede num">{detail}</p>
        <ul className="seating">
          {seats.map((seat) => (
            <li key={seat.name} className="row">
              <Face name={seat.name} bot />
              <span className="row-main">
                {seat.name}
                <small>{noteOn(seat, rivals)}</small>
              </span>
            </li>
          ))}
        </ul>
      </Page>
    </Split>
  )
}

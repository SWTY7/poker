import { useState } from 'react'
import { prizesFor, recordOf, tourStatus, type CityStatus, type TourData } from '../game/tour'
import { ordinal } from '../utils/format'
import { Lock, money, Page } from './parts'
import { CityPicture, Split, useWide } from './Split'
import { nextCity } from './tour-next'

interface TourHubProps {
  tour: TourData
  bankroll: number
  onPlay: (cityId: string) => void
  onBack: () => void
}

function recordLine(best: number, wins: number): string {
  return wins === 0 ? `Best ${ordinal(best)}` : `Best ${ordinal(best)} · ${wins} ${wins === 1 ? 'win' : 'wins'}`
}

/** One city: a line, or with `open` everything about it and the way in. */
export function CityRow({
  status,
  tour,
  open,
  picture,
  onOpen,
  onPlay,
}: {
  status: CityStatus
  tour: TourData
  open: boolean
  /** Draw the city here, when there is no room for it at the side. */
  picture?: boolean
  onOpen: (cityId: string) => void
  onPlay: (cityId: string) => void
}) {
  const { city, playable, unlocked, reason } = status
  const record = recordOf(tour, city.id)
  if (!open) {
    return (
      <li data-city={city.id}>
        <button type="button" className={`row tour-row ${unlocked ? '' : 'tour-locked'}`} onClick={() => onOpen(city.id)}>
          <span className="row-main">{city.city}</span>
          {unlocked ? (
            <span className="row-end num">{record.best === null ? money(city.buyIn) : ordinal(record.best)}</span>
          ) : (
            <>
              <span className="sr-only">Locked</span>
              <Lock />
            </>
          )}
        </button>
      </li>
    )
  }
  return (
    <li data-city={city.id} className="tour-open">
      {picture && <CityPicture id={city.id} shape="wide" />}
      <h2>{city.city}</h2>
      <p className="muted num">
        Buy-in {money(city.buyIn)}
        <br />
        First prize {money(prizesFor(city)[0])}
        {record.best !== null && (
          <>
            <br />
            {recordLine(record.best, record.wins)}
          </>
        )}
      </p>
      {playable ? (
        <button type="button" className="btn-go tour-play" onClick={() => onPlay(city.id)} aria-label={`Play in ${city.city}`}>
          Play
        </button>
      ) : (
        <p className="tour-reason">{reason}</p>
      )}
    </li>
  )
}

/** The World Tour: nine cities, one of them opened up. */
export function TourHub({ tour, bankroll, onPlay, onBack }: TourHubProps) {
  const statuses = tourStatus(tour, bankroll)
  const [open, setOpen] = useState(() => nextCity(statuses, tour).city.id)
  const wide = useWide()
  return (
    <Split city={open}>
      <Page title="World Tour" onBack={onBack} end={money(bankroll)} className="tour">
        <ol>
          {statuses.map((status) => (
            <CityRow
              key={status.city.id}
              status={status}
              tour={tour}
              open={status.city.id === open}
              picture={!wide}
              onOpen={setOpen}
              onPlay={onPlay}
            />
          ))}
        </ol>
        <p className="muted tour-note num">
          Six players, top three paid. Finish top 3 to open the next city.
          {tour.winnings > 0 && ` You have won ${money(tour.winnings)} on tour.`}
        </p>
      </Page>
    </Split>
  )
}

import { canClaimDailyStake, DAILY_STAKE_AMOUNT, DAILY_STAKE_THRESHOLD, type Profile } from '../game/profile'
import { tourStatus, type TourData } from '../game/tour'
import { Card } from './Card'
import { LinkRow, money } from './parts'
import { nextCity } from './tour-next'

interface HomeProps {
  profile: Profile
  tour: TourData
  /** Set when a home game this phone was hosting can be reopened. */
  openRoom: string | null
  onTour: () => void
  onQuick: () => void
  onCash: () => void
  onHomeGame: () => void
  onClaimDailyStake: () => void
  onYourPlay: () => void
  onSettings: () => void
}

/** The front door. The World Tour is the one thing it offers; the rest is a short list. */
export function Home({ profile, tour, openRoom, onTour, onQuick, onCash, onHomeGame, onClaimDailyStake, onYourPlay, onSettings }: HomeProps) {
  const statuses = tourStatus(tour, profile.bankroll)
  const next = nextCity(statuses, tour)
  const started = Object.keys(tour.cities).length > 0
  const broke = profile.bankroll <= DAILY_STAKE_THRESHOLD
  return (
    <main className="home">
      <div className="home-words">
        <div className="page-top">
          <span className="home-name">Poker</span>
          <span className="muted num">{money(profile.bankroll)}</span>
        </div>
        <div className="home-cards" aria-hidden="true">
          <Card card={{ rank: 'A', suit: 'spades' }} />
          <Card card={{ rank: 'A', suit: 'hearts' }} />
        </div>
        <div className="home-tour">
          <h1>World Tour</h1>
          <p className="muted num">
            {started ? 'Next' : 'First'}: {next.city.city}, {money(next.city.buyIn)} to enter
          </p>
          <button type="button" className="btn-go" onClick={onTour}>
            {started ? 'Continue' : 'Start'}
          </button>
        </div>
        <nav className="home-rows" aria-label="Other games">
          {canClaimDailyStake(profile) && (
            <button type="button" className="row" onClick={onClaimDailyStake}>
              <span className="row-main">
                Nearly out of money
                <small>Take today’s stake and keep playing</small>
              </span>
              <span className="pill home-stake">+{money(DAILY_STAKE_AMOUNT)}</span>
            </button>
          )}
          <LinkRow label="Quick play" end="No money at stake" onClick={onQuick} />
          <LinkRow
            label="Cash game"
            end={broke && !canClaimDailyStake(profile) ? 'New stake tomorrow' : 'Your stakes'}
            onClick={onCash}
          />
          <LinkRow label="Home game" end={openRoom ? `Room ${openRoom} is open` : 'With friends'} onClick={onHomeGame} />
        </nav>
        <div className="home-quiet">
          <button type="button" className="pill" onClick={onYourPlay}>
            Your play
          </button>
          <button type="button" className="pill" onClick={onSettings}>
            Settings
          </button>
        </div>
      </div>
    </main>
  )
}

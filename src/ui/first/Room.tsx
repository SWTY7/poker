import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CITIES } from '../../game/tour'
import { CardBack, CardRow, CardSlot } from '../Card'
import type { Say } from '../say'
import { chips } from '../slider'
import type { StageHero, StageSeat } from '../Stage'
import type { Card } from '../../poker/card'
import { Chips } from './Chips'
import { castFor, personUrl, roomUrl } from './people'
import { DROP, seatPlan, type Point } from './plan'

interface RoomProps {
  place: string
  say: Say
  board: Card[]
  pot: number
  hero: StageHero | null
  seats: StageSeat[]
}

const at = ({ x, y }: Point): React.CSSProperties => ({ left: x, top: y })

/** The scene's size, and what the notch and the home bar take from it. */
function useScene() {
  const ref = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState({ w: 1194, h: 834, top: 0, bottom: 0, right: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      if (el.clientWidth === 0) return
      const css = getComputedStyle(el)
      setScene({
        w: el.clientWidth,
        h: el.clientHeight,
        top: parseFloat(css.paddingTop) || 0,
        bottom: parseFloat(css.paddingBottom) || 0,
        right: parseFloat(css.paddingRight) || 0,
      })
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, scene] as const
}

/** What a name tag says under the name: what they just did, how they stand, or their chips. */
function tagLine(seat: StageSeat, say: Say, short: boolean): string {
  if (say.who?.id === seat.id && !seat.winner) {
    const did = say.text.startsWith(seat.name) ? say.text.slice(seat.name.length + 1) : say.text
    // The amount is on the felt as well, so a short tag can leave it out.
    return short ? did.replace(/( to| for)? [\d,]+$/, '') : did
  }
  // Folded people are dark already; on a small screen that says it.
  if (short && seat.dim) return ''
  return seat.status ?? chips(seat.stack)
}

/**
 * First Seat: you sit at the table and everyone else sits around it. The room
 * and the people are pictures; the table, the cards and the chips are drawn
 * here from `seatPlan`, so they fit any screen.
 */
export function Room({ place, say, board, pot, hero, seats }: RoomProps) {
  const [ref, { w, h, top, bottom, right }] = useScene()
  const plan = useMemo(() => seatPlan(seats.length, w, h, { top, bottom, right }), [seats.length, w, h, top, bottom, right])
  const cast = castFor(seats)
  const { cx, cy, rx, ry, rail } = plan.table
  // Half an ellipse at the far end; the sides then run on below the screen.
  const outline = (inset: number) =>
    `M${cx - rx + inset} ${h + 400}V${cy}A${rx - inset} ${ry - inset} 0 0 1 ${cx + rx - inset} ${cy}V${h + 400}Z`
  const room = roomUrl(CITIES.find((c) => c.city === place)?.id)
  const horizon = cy - ry
  const chip = Math.max(17, Math.min(28, plan.board.card * 0.36))
  const notice = say.always || say.text === 'Paused' || say.text.startsWith('Blinds') ? say.text : say.sub?.startsWith('Blinds') ? say.sub : null

  return (
    <div className="fs" ref={ref} data-tall={plan.tall || undefined} data-tight={plan.tight || undefined}>
      {room && <img className="fs-room" src={room} alt="" style={{ height: plan.tall ? horizon + Math.max(90, h * 0.14) : Math.max(h * 0.86, w * 0.6) }} />}

      <svg className="fs-table" width={w} height={h} aria-hidden="true">
        <defs>
          <radialGradient id="fs-felt" gradientUnits="userSpaceOnUse" cx={cx} cy={plan.board.y} r={Math.max(rx, h * 0.45)}>
            <stop offset="0" stopColor="#2f8a5b" />
            <stop offset=".55" stopColor="#1c6a43" />
            <stop offset="1" stopColor="#0d3d27" />
          </radialGradient>
          <linearGradient id="fs-rail" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={horizon} y2={cy}>
            <stop offset="0" stopColor="#8a5535" />
            <stop offset=".5" stopColor="#5b3421" />
            <stop offset="1" stopColor="#3a2016" />
          </linearGradient>
        </defs>
        <path d={outline(-rail * 0.5)} fill="#0007" transform={`translate(0 ${rail * 0.7})`} />
        <path d={outline(-rail * 0.5)} fill="#22120c" />
        <path d={outline(-rail * 0.3)} fill="url(#fs-rail)" />
        <path d={outline(0)} fill="none" stroke="#ffd9a8" strokeOpacity=".22" strokeWidth={rail * 0.16} />
        <path d={outline(rail * 0.5)} fill="#1a0e09" />
        <path d={outline(rail * 0.62)} fill="#c9963f" />
        <path d={outline(rail * 0.74)} fill="url(#fs-felt)" />
        <path d={outline(rail * 1.9)} fill="none" stroke="#e2c27a" strokeOpacity=".38" strokeWidth="1.5" />
      </svg>

      {seats.map((s, i) => {
        const p = plan.seats[i]
        const id = cast.get(s.id) ?? ''
        const line = tagLine(s, say, plan.tight)
        const width = (p.size * 8) / 9
        // Nearer people are drawn over those further away.
        const depth = Math.round(p.y)
        const talking = say.who?.id === s.id || s.winner
        // Kept inside the screen: about this wide, half on each side.
        const half = Math.max(s.name.length, line.length) * 4 + 16
        const headTop = p.y + p.size * (DROP - 0.93)
        return (
          <div key={s.id} role="group" aria-label={s.name} data-out={s.status === 'Out' || undefined}>
            <span
              className="fs-shadow"
              style={{ left: p.x, top: p.y, width: p.size * 0.72, height: p.size * 0.16, zIndex: depth }}
            />
            <img
              className={`fs-person${s.dim ? ' fs-dim' : ''}`}
              src={personUrl(id, p.turn !== 0)}
              alt=""
              style={{
                left: p.x - width / 2,
                top: p.y - p.size * (1 - DROP),
                width,
                height: p.size,
                zIndex: depth,
                transform: p.turn === -1 ? 'scaleX(-1)' : undefined,
              }}
            />
            <p
              className="fs-tag"
              data-talking={talking || undefined}
              data-acting={s.acting || undefined}
              data-dim={s.dim || undefined}
              style={{ left: Math.min(Math.max(p.x, half), w - half), top: headTop, zIndex: talking || s.acting ? 2000 : 1000 + depth }}
            >
              <b>{s.name}</b>
              {line && <span>{line}</span>}
            </p>
            {s.bet > 0 && (
              <span className="fs-bet" style={at(p.bet)} aria-label={`Bet ${chips(s.bet)}`}>
                <Chips amount={s.bet} size={chip} />
                {chips(s.bet)}
              </span>
            )}
            {s.dealer && (
              <span className="fs-dealer" style={at(p.dealer)} role="img" aria-label="Dealer">
                D
              </span>
            )}
            {s.cards && s.cards.length > 0 && (
              <span className="fs-shown" style={{ ...at(p.shown), '--w': `${p.shown.card}px` } as React.CSSProperties}>
                <CardRow cards={s.cards} label={`${s.name}’s cards`} />
              </span>
            )}
          </div>
        )
      })}

      <div className="fs-board" style={{ ...at(plan.board), '--w': `${plan.board.card}px`, '--card-gap': `${plan.board.gap}px` } as React.CSSProperties}>
        <CardRow cards={board} slots={5} label="Board" />
      </div>
      <p className="fs-pot" style={at(plan.pot)}>
        Pot {chips(pot)}
      </p>

      <div className="fs-shade" />

      {hero && (
        <>
          <div
            className={`fs-hero${hero.dim ? ' fs-hero-dim' : ''}`}
            style={{ ...at(plan.hero), '--w': `${plan.hero.card}px` } as React.CSSProperties}
          >
            {hero.cards === 'back' ? (
              <span className="cards" role="group" aria-label="Your cards, face down">
                <CardBack />
                <CardBack />
              </span>
            ) : hero.cards && hero.cards.length > 0 ? (
              <CardRow cards={hero.cards} label="Your cards" />
            ) : hero.cards ? (
              <span className="cards" aria-hidden="true">
                <CardSlot />
                <CardSlot />
              </span>
            ) : null}
            <p className="fs-stack">
              {hero.dealer && (
                <span className="fs-dealer" role="img" aria-label="Dealer">
                  D
                </span>
              )}
              {hero.label}
            </p>
          </div>
          {hero.bet > 0 && (
            <span className="fs-bet" style={at(plan.heroBet)} aria-label={`Your bet ${chips(hero.bet)}`}>
              <Chips amount={hero.bet} size={chip} />
              {chips(hero.bet)}
            </span>
          )}
        </>
      )}

      {notice && (
        <div className="fs-notice" key={notice} style={{ '--dial': `${plan.dial}px`, '--hero-end': `${plan.hero.x + plan.hero.card * 0.95}px` } as React.CSSProperties}>
          <strong>{notice}</strong>
          {say.always && say.sub && <span>{say.sub}</span>}
        </div>
      )}
    </div>
  )
}

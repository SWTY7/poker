import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ActionType } from '../poker/game-state'
import { chips, potShare, railMarks, railModel, railStops, raiseTo, type RailInput, type RailMove } from './slider'

/**
 * Presses are ignored this long after the slider appears or is let go: the
 * thumb that dealt the hand or dragged the knob must not play by accident.
 */
export const PRESS_GUARD_MS = 250
/** After a play, the slider answers again only if the table refused it (a home game's server can). */
const PLAYED_MS = 1500
/** Below this width the slider uses its phone proportions. */
const NARROW = 560
const TICKS = 25

interface RailProps extends RailInput {
  /** The big blind, which − and + move by. */
  unit: number
  onAction: (type: ActionType, amount?: number) => void
}

/** Where everything sits along the rail, in pixels. */
function measure(w: number, hasFold: boolean, raiseCount: number, baseLabel: string) {
  const narrow = w < NARROW
  const pad = narrow ? 6 : 7
  const foldW = hasFold ? (narrow ? w * 0.177 : w * 0.13) : 0
  const baseLeft = hasFold ? (narrow ? w * 0.2 : w * 0.145) : pad
  const baseW = raiseCount === 0 ? w - pad - baseLeft : narrow ? w * 0.423 : w * 0.215
  const from = baseLeft + baseW + (narrow ? 14 : w * 0.04)
  const to = w - (narrow ? 26 : 60)
  const raiseW = narrow ? Math.max(100, w * 0.29) : w * 0.27
  // The plain action stays readable to the left of a raise. On a phone Fold
  // steps aside meanwhile, so nearly the whole rail is the amount.
  const labelLeft = narrow ? pad + 4 : baseLeft
  const labelW = narrow ? Math.min(w * 0.3, 14 + baseLabel.length * 8.5) : w * 0.17
  const foldKnob = narrow ? w * 0.26 : w * 0.16
  return {
    narrow,
    pad,
    foldW,
    baseLeft,
    baseW,
    base: baseLeft + baseW / 2,
    from,
    to,
    raiseW,
    labelLeft,
    labelW,
    foldKnob,
    fold: pad + foldKnob / 2,
    raiseMin: labelLeft + labelW + raiseW / 2 + 4,
    raiseMax: w - pad - raiseW / 2,
    // Under the finger the scale starts a little before its first tick.
    gripFrom: baseLeft + baseW * (narrow ? 0.88 : 1),
  }
}
type Geometry = ReturnType<typeof measure>

/** Where along the raise scale (0 to 1) a move sits. */
function shareOf(move: RailMove, raises: RailMove[], max: number): number {
  if (raises.length < 2 || move.allIn) return 1
  const value = move.amount ?? max
  let i = raises.findIndex((r) => (r.amount ?? max) >= value)
  if (i <= 0) i = i === 0 ? 0 : raises.length - 1
  if (i === 0) return 0
  const lo = raises[i - 1].amount ?? max
  const hi = raises[i].amount ?? max
  return (i - 1 + (hi > lo ? (value - lo) / (hi - lo) : 1)) / (raises.length - 1)
}

/**
 * One slider for every decision: left to fold, right to raise, press to play.
 * Letting go never plays. Calling or checking is a single press; folding and
 * raising are a slide and a press; a call that takes your whole stack asks
 * for a second press. Mount it fresh for each decision (a `key` per spot).
 */
export function Rail({ onAction, unit, ...input }: RailProps) {
  const model = railModel(input)
  const stops = railStops(model)
  const { fold, base, raises } = model

  const [move, setMove] = useState<RailMove>(base)
  const [armed, setArmed] = useState(false)
  const [dragX, setDragX] = useState<number | null>(null)
  const [typing, setTyping] = useState(false)
  const [width, setWidth] = useState(1000)
  const rail = useRef<HTMLDivElement>(null)
  const blockedUntil = useRef(0)
  const drag = useRef<{ start: number; offset: number; moved: boolean; id: number; whole: boolean } | null>(null)

  useLayoutEffect(() => {
    const el = rail.current
    if (!el) return
    const read = () => el.clientWidth > 0 && setWidth(el.clientWidth)
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    blockedUntil.current = performance.now() + PRESS_GUARD_MS
  }, [])

  const g: Geometry = measure(width, fold !== null, raises.length, base.label)
  // A phone's raise scale runs the whole way from the plain action to the far end.
  const wide = g.narrow && raises.length > 1
  const go = useCallback((next: RailMove | null | undefined) => {
    if (!next) return
    setMove(next)
    setArmed(false)
  }, [])

  const play = () => {
    if (performance.now() < blockedUntil.current) return
    if (move.zone === 'base' && move.allIn && !armed) {
      setArmed(true)
      blockedUntil.current = performance.now() + PRESS_GUARD_MS + 100
      return
    }
    // One decision, one play: a double press must not answer the next one too.
    blockedUntil.current = performance.now() + PLAYED_MS
    onAction(move.type, move.amount)
  }

  const centre = (m: RailMove): number => {
    if (m.zone === 'fold') return g.fold
    if (m.zone === 'base') return g.base
    const share = shareOf(m, raises, input.maxRaiseTo)
    if (wide) return g.raiseMin + (g.raiseMax - g.raiseMin) * share
    const tick = g.from + (g.to - g.from) * share
    return Math.min(Math.max(tick, g.raiseMin), g.raiseMax)
  }

  /**
   * The stop under a finger at `x`. `whole`: the knob was already on a raise
   * when the finger came down, so the amount follows the knob along the whole
   * scale. Coming from the plain action, the scale starts where that one ends.
   */
  const moveAt = (x: number, whole: boolean): RailMove => {
    if (whole) {
      if (x < g.raiseMin - 36) return base
      const share = Math.min(1, Math.max(0, (x - g.raiseMin) / (g.raiseMax - g.raiseMin)))
      return raises[Math.round(share * (raises.length - 1))]
    }
    if (fold && x < (g.fold + g.base) / 2 - (g.narrow ? 0 : width * 0.02)) return fold
    if (raises.length === 0 || x < g.gripFrom) return base
    if (raises.length === 1) return x > (g.gripFrom + g.to) / 2 ? raises[0] : base
    const share = Math.min(1, Math.max(0, (x - g.gripFrom) / (g.to - g.gripFrom)))
    return raises[Math.round(share * (raises.length - 1))]
  }

  const localX = (e: React.PointerEvent) => e.clientX - (rail.current?.getBoundingClientRect().left ?? 0)

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || drag.current) return
    const x = localX(e)
    const whole = wide && move.zone === 'raise'
    const onKnob = (e.target as HTMLElement).closest('.rail-knob')
    if (onKnob) {
      drag.current = { start: x, offset: centre(move) - x, moved: false, id: e.pointerId, whole }
    } else {
      // A tap on Fold, the amount or the scale only brings the knob there.
      drag.current = { start: x, offset: 0, moved: true, id: e.pointerId, whole }
      rail.current?.setPointerCapture?.(e.pointerId)
      go(moveAt(x, whole))
      setDragX(x)
    }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const x = localX(e)
    if (!d.moved) {
      if (Math.abs(x - d.start) < 6) return
      d.moved = true
      rail.current?.setPointerCapture?.(e.pointerId)
    }
    // Grabbing the knob off-centre must not keep the far end out of reach.
    const at = x + d.offset * Math.max(0, 1 - Math.abs(x - d.start) / 80)
    setDragX(at)
    const next = moveAt(at, d.whole)
    if (next.zone !== 'raise') d.whole = false
    if (next.zone !== move.zone || next.amount !== move.amount || next.type !== move.type) go(next)
  }
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    setDragX(null)
    if (d.moved) blockedUntil.current = performance.now() + PRESS_GUARD_MS
  }

  const index = Math.max(
    0,
    stops.findIndex((s) =>
      s.zone === move.zone && (s.zone !== 'raise' || s.allIn === move.allIn && (s.allIn || (s.amount ?? 0) >= (move.amount ?? 0))),
    ),
  )
  const nudge = (by: number) => {
    const now = move.zone === 'raise' ? (move.amount ?? input.maxRaiseTo) : input.minRaiseTo
    if (move.zone === 'raise' && by < 0 && now <= input.minRaiseTo) return go(base)
    go(raiseTo(input, now + by))
  }
  const sizable = raises.length > 1

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (document.querySelector('.sheet')) return
      const target = event.target as HTMLElement | null
      const onSlider = target?.classList.contains('rail-range')
      if (target && !onSlider && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const key = event.key.toLowerCase()
      if (key === 'enter') {
        if (target?.closest('button, a')) return
        event.preventDefault()
        if (!event.repeat) play()
      } else if ((key === 'arrowleft' || key === 'arrowright') && !onSlider) {
        event.preventDefault()
        go(stops[Math.min(stops.length - 1, Math.max(0, index + (key === 'arrowright' ? 1 : -1)))])
      } else if (key === 'f') go(fold)
      else if (key === 'c' || key === 'k') {
        if (event.repeat || (key === 'k' && base.type !== 'check')) return
        // The knob may be on a raise: bring it back first, then play.
        if (move.zone !== 'base') go(base)
        else play()
      } else if (key === 'r') go(raises[0])
      else if (key === 'a') go(raises[raises.length - 1])
      else if (sizable && (key === '1' || key === '2' || key === '3')) {
        go(raiseTo(input, potShare(input, { 1: 0.5, 2: 0.75, 3: 1 }[key])))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const knobW = move.zone === 'fold' ? g.foldKnob : move.zone === 'base' ? g.baseW : g.raiseW
  const limits = move.zone === 'raise' ? [g.raiseMin, g.raiseMax] : [g.pad + knobW / 2, width - g.pad - knobW / 2]
  const at = dragX === null ? centre(move) : Math.min(Math.max(dragX, limits[0]), Math.max(limits[0], limits[1]))
  const spread = wide && move.zone === 'raise'
  const scale = spread ? [g.raiseMin - knobW / 2 + 12, g.raiseMax + knobW / 2 - 14] : [g.from, g.to]
  const split = g.narrow && move.zone === 'raise' ? /^(\D+) ([\d,]+)$/.exec(move.label) : null
  const label = armed ? 'Press again: all in' : move.label
  const hint =
    move.zone === 'fold' ? 'Press to fold' : raises.length === 0 ? (fold ? 'Slide to fold' : '') : 'Slide to raise'

  return (
    <div className={`rail-box${g.narrow ? ' rail-narrow' : ''}`} data-zone={move.zone}>
      <div className="rail-marks num" aria-hidden="true">
        {railMarks(model, g.narrow).map((m) => (
          <span key={m.at} style={{ left: scale[0] + (scale[1] - scale[0]) * m.at }}>
            {m.label}
          </span>
        ))}
      </div>

      <div
        className={`rail${dragX === null ? '' : ' rail-dragging'}`}
        ref={rail}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <input
          type="range"
          className="rail-range"
          min={0}
          max={stops.length - 1}
          step={1}
          value={index}
          aria-label="Your move. Arrow keys choose, Enter plays."
          aria-valuetext={label}
          onChange={(e) => go(stops[Number(e.target.value)])}
        />
        {fold && move.zone !== 'fold' && !spread && (
          <span className="rail-label" style={{ left: g.narrow ? g.pad : 0, width: g.foldW }} aria-hidden="true">
            Fold
          </span>
        )}
        {move.zone !== 'base' && (
          <span
            className="rail-label num"
            style={
              move.zone === 'raise'
                ? { left: g.labelLeft, width: g.labelW }
                : { left: g.baseLeft + (g.narrow ? g.baseW * 0.25 : 0), width: g.baseW * (g.narrow ? 0.75 : 1) }
            }
            aria-hidden="true"
          >
            {base.label}
          </span>
        )}
        {raises.length > 0 && (
          <span className="rail-ticks" aria-hidden="true">
            {Array.from({ length: raises.length === 1 ? 1 : TICKS }, (_, i) => {
              const x = raises.length === 1 ? g.to : scale[0] + ((scale[1] - scale[0]) * i) / (TICKS - 1)
              const hidden = x > at - knobW / 2 - 8 && x < at + knobW / 2 + 8
              const passed = move.zone === 'raise' && !spread && x < at
              return <i key={i} data-tall={i % 8 === 0 || undefined} style={{ left: x, opacity: hidden || passed ? 0 : 1 }} />
            })}
          </span>
        )}
        <button
          type="button"
          className="rail-knob num"
          style={{ width: knobW, transform: `translateX(${at - knobW / 2}px)` }}
          aria-label={label}
          // A held Enter repeats the click; only a fresh press may play.
          onKeyDown={(e) => e.repeat && (e.key === 'Enter' || e.key === ' ') && e.preventDefault()}
          onClick={play}
        >
          <svg viewBox="0 0 10 18" aria-hidden="true" data-off={move.zone === 'fold' || (!fold && move.zone === 'base') || undefined}>
            <path d="M8 2 2 9l6 7" />
          </svg>
          {split ? (
            <span className="rail-two">
              <small>{split[1]}</small>
              {split[2]}
            </span>
          ) : (
            <span>{label}</span>
          )}
          <svg viewBox="0 0 10 18" aria-hidden="true" data-off={raises.length === 0 && move.zone !== 'fold' || undefined}>
            <path d="M2 2l6 7-6 7" />
          </svg>
        </button>
      </div>

      <div className="rail-under">
        {move.zone === 'raise' && sizable ? (
          typing ? (
            <TypeAmount
              from={move.amount ?? input.maxRaiseTo}
              min={input.minRaiseTo}
              max={input.maxRaiseTo}
              onDone={(n) => {
                if (n !== null) go(raiseTo(input, n))
                setTyping(false)
              }}
            />
          ) : (
            <div className="rail-sizes" role="group" aria-label="Raise size">
              <button type="button" aria-label={`Less, by ${chips(unit)}`} onClick={() => nudge(-unit)}>
                −
              </button>
              <button type="button" onClick={() => go(raiseTo(input, potShare(input, 0.5)))}>
                ½ pot
              </button>
              <button type="button" onClick={() => go(raiseTo(input, potShare(input, 1)))}>
                Pot
              </button>
              <button type="button" onClick={() => setTyping(true)}>
                Type
              </button>
              <button type="button" aria-label={`More, by ${chips(unit)}`} onClick={() => nudge(unit)}>
                +
              </button>
            </div>
          )
        ) : (
          <p
            className="rail-hint"
            style={g.narrow || raises.length === 0 || move.zone === 'fold' ? undefined : { left: g.from, transform: 'none' }}
          >
            {g.narrow && hint === 'Slide to raise' ? 'Slide, then press' : hint}
          </p>
        )}
      </div>
    </div>
  )
}

function TypeAmount({
  from,
  min,
  max,
  onDone,
}: {
  from: number
  min: number
  max: number
  onDone: (amount: number | null) => void
}) {
  const [text, setText] = useState(String(from))
  return (
    <form
      className="rail-type"
      onSubmit={(e) => {
        e.preventDefault()
        const n = Math.round(Number(text))
        onDone(text.trim() !== '' && Number.isFinite(n) ? n : null)
      }}
    >
      <input
        autoFocus
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone(null)
        }}
        aria-label={`Raise to, from ${chips(min)} to ${chips(max)}`}
      />
      <button type="submit">Set</button>
    </form>
  )
}

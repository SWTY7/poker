import { useCallback, useEffect, useRef, useState } from 'react'
import type { ActionType } from '../../poker/game-state'
import { PLAYED_MS, PRESS_GUARD_MS, TypeAmount } from '../Rail'
import { potShare, railModel, raiseTo, type RailInput, type RailMove } from '../slider'
import { dialAngle, shareOf, turnBy } from './turn'

const TICKS = 41

interface DialProps extends RailInput {
  onAction: (type: ActionType, amount?: number) => void
}

const spot = (angle: number, r: number) => {
  const a = (angle * Math.PI) / 180
  return [Math.sin(a) * r, -Math.cos(a) * r]
}

/**
 * Fold and Call are buttons; a brass dial sets the raise and its middle plays
 * it. Turning never plays. Anything that puts your whole stack in asks for a
 * second press. Mount it fresh for each decision (a `key` per spot).
 */
export function Dial({ onAction, ...input }: DialProps) {
  const { fold, base, raises } = railModel(input)
  const sizable = raises.length > 1

  const [raise, setRaise] = useState<RailMove | undefined>(raises[0])
  const [turned, setTurned] = useState(false)
  const [armed, setArmed] = useState<'base' | 'raise' | null>(null)
  const [typing, setTyping] = useState(false)
  const [grabbed, setGrabbed] = useState(false)
  const dial = useRef<HTMLDivElement>(null)
  const blockedUntil = useRef(0)
  const drag = useRef<{ id: number; angle: number; share: number; x: number; y: number; moved: boolean } | null>(null)

  useEffect(() => {
    blockedUntil.current = performance.now() + PRESS_GUARD_MS
  }, [])

  const choose = useCallback((next: RailMove | null | undefined) => {
    if (!next) return
    setRaise(next)
    setTurned(true)
    setArmed(null)
  }, [])

  const play = (move: RailMove | null | undefined) => {
    if (!move || performance.now() < blockedUntil.current) return
    if (move.allIn && armed !== move.zone) {
      setArmed(move.zone === 'base' ? 'base' : 'raise')
      blockedUntil.current = performance.now() + PRESS_GUARD_MS + 100
      return
    }
    // One decision, one play: a double press must not answer the next one too.
    blockedUntil.current = performance.now() + PLAYED_MS
    onAction(move.type, move.amount)
  }

  const share = raise ? shareOf(raise, raises, input.maxRaiseTo) : 0
  const index = Math.round(share * (raises.length - 1))

  /** The finger's angle around the dial, or null too near the middle to tell. */
  const angleOf = (e: React.PointerEvent): number | null => {
    const box = dial.current?.getBoundingClientRect()
    if (!box) return null
    const [x, y] = [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2]
    return Math.hypot(x, y) < 14 ? null : (Math.atan2(x, -y) * 180) / Math.PI
  }
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || drag.current || !sizable) return
    drag.current = { id: e.pointerId, angle: angleOf(e) ?? 0, share, x: e.clientX, y: e.clientY, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const angle = angleOf(e)
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return
      d.moved = true
      setGrabbed(true)
      dial.current?.setPointerCapture?.(e.pointerId)
    }
    if (angle === null) return
    d.share = turnBy(d.share, d.angle, angle)
    d.angle = angle
    choose(raises[Math.round(d.share * (raises.length - 1))])
  }
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    setGrabbed(false)
    if (d.moved) blockedUntil.current = performance.now() + PRESS_GUARD_MS
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (document.querySelector('.sheet')) return
      const target = event.target as HTMLElement | null
      const onRange = target?.classList.contains('dial-range')
      if (target && !onRange && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const key = event.key.toLowerCase()
      const step = key === 'arrowright' || key === 'arrowup' ? 1 : key === 'arrowleft' || key === 'arrowdown' ? -1 : 0
      if (step !== 0 && !onRange) {
        if (!sizable) return
        event.preventDefault()
        choose(raises[Math.min(raises.length - 1, Math.max(0, turned ? index + step : index))])
      } else if (event.repeat) return
      else if (key === 'enter') {
        if (target?.closest('button, a')) return
        event.preventDefault()
        play(turned ? raise : base)
      } else if (key === 'f') play(fold)
      else if (key === 'c' || (key === 'k' && base.type === 'check')) play(base)
      else if (key === 'r') choose(raises[0])
      else if (key === 'a') choose(raises[raises.length - 1])
      else if (sizable && (key === '1' || key === '2' || key === '3')) {
        choose(raiseTo(input, potShare(input, { 1: 0.5, 2: 0.75, 3: 1 }[key])))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const angle = dialAngle(share)
  const split = raise ? /^(\D+) ([\d,]+)$/.exec(raise.label) : null
  const words = armed === 'raise' ? ['Press again', 'All in'] : split ? [split[1], split[2]] : ['', raise?.label ?? '']
  const [hx, hy] = spot(angle, 64)

  return (
    <div className="dial-box" data-raise={raise ? '' : undefined}>
      {fold && (
        <button type="button" className="fs-key fs-fold" onClick={() => play(fold)}>
          Fold
        </button>
      )}
      <button type="button" className="fs-key fs-key-go fs-call num" onClick={() => play(base)}>
        {armed === 'base' ? 'Press again: all in' : base.label}
      </button>

      {raise && (
        <div
          className={`dial${grabbed ? ' dial-grabbed' : ''}`}
          ref={dial}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          {sizable && (
            <input
              type="range"
              className="dial-range"
              min={0}
              max={raises.length - 1}
              step={1}
              value={index}
              aria-label="Raise size. Arrow keys turn, Enter plays."
              aria-valuetext={raise.label}
              onChange={(e) => choose(raises[Number(e.target.value)])}
            />
          )}
          <svg viewBox="-100 -100 200 200" aria-hidden="true">
            <defs>
              <linearGradient id="dial-brass" x1="0" y1="0" x2=".7" y2="1">
                <stop stopColor="#ffe9b8" />
                <stop offset=".35" stopColor="#c9963f" />
                <stop offset=".6" stopColor="#8a5d20" />
                <stop offset="1" stopColor="#e2b25e" />
              </linearGradient>
            </defs>
            <circle r="99" fill="#140d0b" />
            {sizable &&
              Array.from({ length: TICKS }, (_, i) => {
                const a = dialAngle(i / (TICKS - 1))
                const [x1, y1] = spot(a, 95)
                const [x2, y2] = spot(a, i % 10 ? 88 : 84)
                const lit = a <= angle + 0.5
                return <path key={i} d={`M${x1} ${y1}L${x2} ${y2}`} stroke={lit ? '#ffdf9a' : '#ffffff55'} strokeWidth={i % 10 ? 1.8 : 2.8} strokeLinecap="round" />
              })}
            <g transform={`rotate(${angle})`}>
              <circle r="79" fill="url(#dial-brass)" transform={`rotate(${-angle})`} />
              {Array.from({ length: 60 }, (_, i) => (
                <path key={i} d="M0-79V-71" stroke="#5a3c14" strokeOpacity=".7" strokeWidth="2.200" transform={`rotate(${i * 6})`} />
              ))}
            </g>
            <circle r="70" fill="url(#dial-brass)" />
            {sizable && (
              <>
                <circle cx={hx} cy={hy} r="4.800" fill="#2a1808" />
                <circle cx={hx} cy={hy} r="2.900" fill="#fff3d6" />
              </>
            )}
          </svg>
          <button type="button" className="dial-play num" onClick={() => play(raise)} aria-label={words.join(' ')}>
            <small>{words[0]}</small>
            <b data-long={words[1].length > 6 || undefined}>{words[1]}</b>
          </button>
        </div>
      )}

      {sizable && turned && (
        <div className="dial-sizes">
          {typing ? (
            <TypeAmount
              from={raise?.amount ?? input.maxRaiseTo}
              min={input.minRaiseTo}
              max={input.maxRaiseTo}
              onDone={(n) => {
                if (n !== null) choose(raiseTo(input, n))
                setTyping(false)
              }}
            />
          ) : (
            <>
              <button type="button" className="pill" onClick={() => choose(raiseTo(input, potShare(input, 0.5)))}>
                ½ pot
              </button>
              <button type="button" className="pill" onClick={() => choose(raiseTo(input, potShare(input, 1)))}>
                Pot
              </button>
              <button type="button" className="pill" onClick={() => setTyping(true)}>
                Type
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

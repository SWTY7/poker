/** Chip values and their colours, biggest first. Repeats a thousand times higher for deep games. */
const COLOURS = ['#d8a62c', '#6d4bb0', '#26262b', '#2b8a57', '#c23a34', '#e9e4d8']
const VALUES = [1000, 500, 100, 25, 5, 1]

/** The piles that stand for an amount: at most three, at most five high. */
export function piles(amount: number): { colour: string; count: number }[] {
  const scale = amount >= 25_000 ? 1000 : 1
  let left = Math.round(amount / scale)
  const out: { colour: string; count: number }[] = []
  VALUES.forEach((value, i) => {
    const count = Math.floor(left / value)
    if (count === 0 || out.length === 3) return
    left -= count * value
    out.push({ colour: COLOURS[i], count: Math.min(count, 5) })
  })
  return out
}

/** A few piles of chips, as wide as `size` per pile. The amount is always written next to them. */
export function Chips({ amount, size = 26 }: { amount: number; size?: number }) {
  const all = piles(amount)
  if (all.length === 0) return null
  const high = Math.max(...all.map((p) => p.count))
  const [w, h] = [40 * all.length + 2, 26 + high * 8]
  return (
    <svg className="fs-chips" viewBox={`0 0 ${w} ${h}`} width={(size * w) / 40} height={(size * h) / 40} aria-hidden="true">
      {all.map((pile, i) => (
        <g key={i} transform={`translate(${21 + i * 40} ${h - 14})`}>
          <ellipse cx="2" cy="4" rx="19" ry="9" fill="#0006" />
          {Array.from({ length: pile.count }, (_, k) => (
            <g key={k} transform={`translate(${((k * 7) % 3) - 1} ${-k * 8})`}>
              <path d="M-18-6V0A18 9 0 0 0 18 0V-6Z" fill={pile.colour} />
              <path d="M-18-6V0A18 9 0 0 0 18 0V-6Z" fill="#0003" />
              <path d="M-4 2.500V8.600h8V2.500ZM-15-1V4.800L-10 7V1ZM15-1V4.800L10 7V1Z" fill="#fffdf5" opacity=".85" />
              <ellipse cy="-6" rx="18" ry="9" fill={pile.colour} />
              <ellipse cy="-6" rx="17.300" ry="8.400" fill="none" stroke="#fff" strokeOpacity=".28" />
              <ellipse cy="-6" rx="14.500" ry="7" fill="none" stroke="#fffdf5" strokeWidth="3.500" strokeDasharray="6 8" opacity=".85" />
              <ellipse cy="-6" rx="10" ry="4.800" fill="#ffffff2e" />
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}

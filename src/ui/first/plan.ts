/**
 * Where everything sits in the First Seat table, in pixels, from the size of
 * the screen alone. Kept apart from the component so every table size can be
 * tested without a browser.
 */
export interface Point {
  x: number
  y: number
}

export interface PlanSeat extends Point {
  /** Height of the person. Their arms rest at `y`. */
  size: number
  /** Which way they are turned: 1 for a person on the left, who looks right. */
  turn: -1 | 0 | 1
  /** Middle of the chips they bet. */
  bet: Point
  dealer: Point
  /** Middle of their two cards when they are shown, and the width of one. */
  shown: Point & { card: number }
}

export interface Plan {
  /** A tall screen: the controls go under the cards instead of beside them. */
  tall: boolean
  /** The far edge is half an ellipse; the near edge runs off the screen. */
  table: { cx: number; cy: number; rx: number; ry: number; rail: number }
  seats: PlanSeat[]
  /** Room between two people is short, so labels are too. */
  tight: boolean
  /** Top middle of the board, and the width of a card. */
  board: Point & { card: number; gap: number }
  /** Middle of the pot line. */
  pot: Point
  /** Top middle of your two cards. */
  hero: Point & { card: number }
  heroBet: Point
  dial: number
}

/** How much of a person's height hangs below the point their arms rest on. */
export const DROP = 0.07
/** Name tag above a head. */
const TAG = 44
const HEADER = 72
/** A phone on its side has less height to give. */
const SHORT_HEADER = 50

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)

/** Angles from the far middle, evenly spaced along the rail. */
function spread(n: number, rx: number, ry: number, reach: number): { angles: number[]; gap: number } {
  if (n === 1) return { angles: [0], gap: Infinity }
  const steps = 180
  const at = (k: number) => ((-reach + (2 * reach * k) / steps) * Math.PI) / 180
  const along = [0]
  for (let k = 1; k <= steps; k++) {
    const [a, b] = [at(k - 1), at(k)]
    along.push(along[k - 1] + Math.hypot(rx * (Math.sin(b) - Math.sin(a)), ry * (Math.cos(b) - Math.cos(a))))
  }
  const gap = along[steps] / (n - 1)
  return { gap, angles: Array.from({ length: n }, (_, i) => at(along.findIndex((d) => d >= gap * i - 1e-6))) }
}

export function seatPlan(n: number, w: number, h: number, safe = { top: 0, bottom: 0, right: 0 }): Plan {
  const tall = h >= w
  const cx = w / 2
  const bottom = h - safe.bottom

  // From the bottom up: the controls, your cards, the pot, the board.
  const dial = tall ? clamp(h * 0.2, 124, 210) : clamp(h * 0.24, 124, 210)
  const heroCard = tall ? clamp(Math.min(h * 0.112, w * 0.24), 62, 150) : clamp(h * 0.155, 58, 170)
  const heroTop = tall ? bottom - 92 - Math.max(dial, heroCard * 1.4 + 34) - 6 : bottom - heroCard * 1.4 - (h < 500 ? 4 : 14)
  const heroX = tall ? 24 + heroCard * 0.85 + (w > 600 ? w * 0.08 : 0) : cx
  const crowd = tall && n > 4
  const gap = tall ? 6 : clamp(h * 0.012, 5, 12)
  const boardCard = tall
    ? Math.min((w - (crowd ? 84 : 48) - 4 * gap) / 5, h * 0.09)
    : clamp(h * 0.092, 38, 100)
  // On a tall screen the raise sizes and your own bet lie between the board and
  // your cards, so the pot goes above the board.
  const under = heroTop - (h < 500 ? 15 : 26)
  const boardTop = (tall ? heroTop - 52 : under - (h < 500 ? 14 : 20)) - boardCard * 1.4
  const potY = tall ? boardTop - 18 : under

  const head = (h < 500 ? SHORT_HEADER : HEADER) + safe.top
  const rail = clamp(Math.min(w, h) * 0.03, 12, 30)
  const reach = n === 1 ? 0 : n === 2 ? 36 : n < 5 ? 52 : crowd ? 84 : n < 7 ? 60 : 66
  let rx: number
  let far: number
  let cy: number
  if (crowd) {
    // Up one side and down the other: the board has the near end to itself.
    rx = cx - (w > 600 ? 90 : 30)
    cy = boardTop - (w > 600 ? 40 : 12)
    far = head + TAG + Math.min((cy - head) * 0.4, 250)
  } else {
    rx = tall ? w * (n > 3 ? 0.56 : 0.6) : Math.min(w * (n > 6 ? 0.46 : 0.47), h * 1.12)
    far = boardTop - (tall ? 100 : clamp(h * 0.1, 34, 90))
    cy = tall ? far + h * 0.2 : far + h * 0.42
  }
  const ry = cy - far
  const { angles, gap: apart } = spread(n, rx, ry, reach)

  const room = far - head - TAG
  const biggest = Math.min(room * 1.06, tall ? w * 0.62 : h * 0.33)
  const base = Math.min(biggest, apart * (tall ? 2.05 : 1.62))
  const middle: Point = { x: cx, y: boardTop + boardCard * 0.4 }

  const seats = angles.map((a): PlanSeat => {
    const size = base * (1 + (crowd ? 0.12 : 0.24) * (1 - Math.cos(a)))
    const edge = size * (crowd ? 0.3 : 0.36)
    const x = clamp(cx + rx * Math.sin(a), edge, w - edge)
    const y = cy - ry * Math.cos(a)
    const len = Math.hypot(middle.x - x, middle.y - y) || 1
    const [ux, uy] = [(middle.x - x) / len, (middle.y - y) / len]
    const side = Math.abs(Math.sin(a))
    const out = size * (0.12 + 0.3 * side) + 20
    const bet = { x: x + ux * out, y: y + uy * out + size * 0.03 * (1 - side) }
    // Never on the board, and on a tall screen never on the pot above it.
    const chip = clamp(boardCard * 0.36, 17, 28)
    if (tall && Math.abs(bet.x - cx) < 90) bet.y = Math.min(bet.y, potY - 12 - chip)
    else if (Math.abs(bet.x - cx) < boardCard * 2.5 + 2 * gap + 44) bet.y = Math.min(bet.y, boardTop - chip * 0.8)
    // Beside a wide screen's dial, not under it.
    if (!tall && bet.y > bottom - dial - 36) bet.x = Math.min(bet.x, w - safe.right - dial - 66)
    // The button lies beside the chips, away from the middle.
    const s = x > cx + 1 ? 1 : -1
    const dealer = { x: x + s * size * (0.34 - 0.2 * side), y: y + size * (0.1 + 0.1 * side) + 6 }
    // Shown cards cover the chest. In a crowd they lie on the felt in front, so
    // they never cover the person next to them.
    const card = crowd ? clamp(apart * 0.38, 27, w < 600 ? 37 : 48) : clamp(Math.min(size * 0.26, apart * 0.42), 32, 62)
    const overBoard = Math.abs(x - cx) < boardCard * 2.5 + 2 * gap + card + 6
    const reachIn = size * (n > 6 ? 0.02 : 0.12) + card * 0.7 * side
    const shown = crowd
      ? { x: clamp(x + ux * reachIn, card + 6, w - card - 6), y: y + uy * reachIn, card }
      : { x, y: Math.min(y + Math.max(size * 0.06, card * 1.4 - size * 0.4), overBoard ? boardTop - 6 : h) - card * 0.7, card }
    if (crowd) shown.y = Math.min(shown.y, (Math.abs(shown.x - cx) < card + 50 ? potY - 14 : boardTop - 4) - card * 0.7)
    return { x, y, size, shown, turn: Math.abs(a) < 0.55 ? 0 : a < 0 ? 1 : -1, bet, dealer }
  })

  return {
    tall,
    table: { cx, cy, rx, ry, rail },
    seats,
    tight: apart < 118 || (tall && w < 600),
    board: { x: cx, y: boardTop, card: boardCard, gap },
    pot: { x: cx, y: potY },
    hero: { x: heroX, y: heroTop, card: heroCard },
    heroBet: tall ? { x: 70, y: heroTop - 26 } : { x: cx + heroCard * 1.12 + 46, y: heroTop + 16 },
    dial,
  }
}

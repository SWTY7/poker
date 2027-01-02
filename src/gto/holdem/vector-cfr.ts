import { classOf, COMBO_A, COMBO_B, COMBO_CLASS, COMBO_COUNT } from '../../math/combos'
import { DECK_SIZE, type CardInt } from '../../poker/fast/cards'
import { evaluateHand } from '../../poker/fast/eval7'
import { createRng } from '../../utils/random'
import { abstractHoldem, type HoldemOptions, type HoldemState } from './abstract-holdem'
import { bucketOf } from './buckets'
import type { VectorCfrSnapshot } from './vector-cfr-checkpoint'

/**
 * Vectorised full-width CFR+ with public chance sampling, for the abstract
 * heads-up Hold'em game.
 *
 * Each iteration samples one full five-card board (the public chance event)
 * and then walks the whole public betting tree once per player. Instead of
 * one hand per walk, every node carries a vector of reach probabilities over
 * all 1326 hole-card combos for each player (zero for combos that share a
 * card with the board). Combos map to information sets through the same
 * abstraction the game uses (preflop class, postflop bucket on the board cards
 * visible at that street, plus the betting history), so the regret of a key is
 * the sum over its combos of their counterfactual regrets.
 *
 * Choices:
 * - One "iteration" = one board, then one traversal updating player 0 and one
 *   updating player 1 (alternating, sequential: the second traversal sees the
 *   regrets the first just wrote). The average-strategy weight is the linear
 *   weight t = iteration number, for both players (CFR+ / linear averaging).
 * - Regrets are floored at 0 after every update (CFR+).
 * - Card removal is exact: a hero combo's value only counts opponent combos
 *   sharing no card with it (inclusion-exclusion over per-card reach sums, so
 *   a node costs O(1326) rather than O(1326^2)).
 * - Showdown: alive combos are sorted by evaluateHand on the full board once
 *   per iteration; wins and losses are prefix sums over that order.
 * - Subtrees whose opponent reach is entirely zero are pruned (value is 0).
 * - `visits` of a key counts the traversals (per player update) in which the
 *   key's combos held positive own reach, i.e. the key was actually reachable.
 *
 * The betting tree is built once from abstract-holdem's own legalActions /
 * apply / infoSet on a template state with placeholder cards, so action sets,
 * order and the betting part of every key are taken from the game itself.
 */

const BOARD_SIZE = [0, 3, 4, 5]
/** Placeholder cards for the template state: hole 0,1 / 2,3 and board 4..8. */
const TEMPLATE_HOLE = [
  [0, 1],
  [2, 3],
]
const TEMPLATE_BOARD = [4, 5, 6, 7, 8]
const ID_SPACE = 2048

export interface PublicNode {
  kind: 'decision' | 'fold' | 'showdown'
  street: number
  /** Acting player (decision nodes). */
  player: number
  /** Betting part of the info set key (everything after `street|bucket|`). */
  hist: string
  actions: string[]
  children: PublicNode[]
  /** Fold nodes: who folded. */
  folded: number
  contributions: [number, number]
  /** Decision nodes: slot index per bucket/class (-1 until first use). */
  slotOf: Int32Array
}

function fillChance(game: ReturnType<typeof abstractHoldem>, start: HoldemState): HoldemState {
  let state = start
  while (!game.isTerminal(state) && game.actor(state) === -1) {
    if (state.board.length < BOARD_SIZE[state.street]) {
      state = { ...state, board: TEMPLATE_BOARD.slice(0, BOARD_SIZE[state.street]) }
    } else {
      state = game.apply(state, '')
    }
  }
  return state
}

/** The public betting tree, built with abstract-holdem's own rules. */
export function buildPublicTree(options: HoldemOptions): { root: PublicNode; nodeCount: number; decisionCount: number } {
  const game = abstractHoldem(options)
  let nodeCount = 0
  let decisionCount = 0
  const slotSize = Math.max(169, options.buckets) + 1

  const build = (raw: HoldemState): PublicNode => {
    const state = fillChance(game, raw)
    nodeCount++
    const contributions: [number, number] = [state.contributions[0], state.contributions[1]]
    if (game.isTerminal(state)) {
      return {
        kind: state.folded >= 0 ? 'fold' : 'showdown',
        street: state.street,
        player: -1,
        hist: '',
        actions: [],
        children: [],
        folded: state.folded,
        contributions,
        slotOf: new Int32Array(0),
      }
    }
    decisionCount++
    const player = game.actor(state) as number
    const key = game.infoSet(state)
    const hist = key.split('|').slice(2).join('|')
    const actions = game.legalActions(state)
    const node: PublicNode = {
      kind: 'decision',
      street: state.street,
      player,
      hist,
      actions,
      children: [],
      folded: -1,
      contributions,
      slotOf: new Int32Array(slotSize).fill(-1),
    }
    for (const action of actions) node.children.push(build(game.apply(state, action)))
    return node
  }

  const root = build({
    ...game.root(),
    hole: TEMPLATE_HOLE.map((h) => [...h]),
    board: [],
  })
  return { root, nodeCount, decisionCount }
}

export interface VectorCfrResult {
  strategy: Map<string, number[]>
  visits: Map<string, number>
  iterations: number
}

export interface VectorCfrOptions {
  iterations?: number
  seconds?: number
  seed: number
  onProgress?: (iteration: number, seconds: number) => void
  /** Test hook: called after every terminal evaluation (copies nothing; read only). */
  probe?: (info: TerminalProbe) => void
  /**
   * Carry on from a saved run. `iterations` stays the total to reach, not the
   * number still to do. Seed and game options must be the ones saved; the
   * result is then bit for bit what the unbroken run gives. `seconds` counts
   * this process only.
   */
  resume?: VectorCfrSnapshot
  /** Called with a copy of the full training state every `snapshotEvery` iterations and at the end. */
  onSnapshot?: (snapshot: VectorCfrSnapshot) => void
  snapshotEvery?: number
}

export interface TerminalProbe {
  node: PublicNode
  hero: number
  board: readonly CardInt[]
  /** Opponent reach in, hero value out (value of combo c is out[off + c]). */
  ro: Float64Array
  out: Float64Array
  off: number
}

/** The information set key for a bucket (or preflop class) at a tree node. */
export function vectorKey(node: PublicNode, bucket: number): string {
  return `${node.street}|${bucket}|${node.hist}`
}

/** The bucket (street 0: the 169-class) a combo falls in on the visible board. */
export function comboBucket(street: number, hole: readonly [CardInt, CardInt], board: CardInt[], buckets: number): number {
  if (street === 0) return classOf(hole[0], hole[1])
  return bucketOf(hole, board.slice(0, BOARD_SIZE[street]), buckets)
}

/** Terminal value of a hole/board deal, exposed for tests: payoff to player 0. */
export function showdownPayoff(hole0: CardInt[], hole1: CardInt[], board: CardInt[], contributions: number[]): number {
  const first = evaluateHand([...hole0, ...board])
  const second = evaluateHand([...hole1, ...board])
  if (first === second) return 0
  return first > second ? contributions[1] : -contributions[0]
}

export function trainVectorCfr(options: HoldemOptions, opts: VectorCfrOptions): VectorCfrResult {
  if (options.cardAbstraction === 'texture') throw new Error('vector CFR supports the bucket abstraction only')
  const { buckets } = options
  const { root } = buildPublicTree(options)
  const N = COMBO_COUNT
  const rng = createRng(opts.seed)

  // Slot storage, one entry per information set key.
  const keyToSlot = new Map<string, number>()
  const slotKeys: string[] = []
  const slotActions: string[] = []
  const regrets: Float64Array[] = []
  const sums: Float64Array[] = []
  const visits: number[] = []
  const lastVisit: number[] = []

  const slotFor = (node: PublicNode, bucket: number): number => {
    const known = node.slotOf[bucket]
    if (known >= 0) return known
    const key = vectorKey(node, bucket)
    const signature = node.actions.join('')
    let slot = keyToSlot.get(key)
    if (slot === undefined) {
      slot = slotKeys.length
      keyToSlot.set(key, slot)
      slotKeys.push(key)
      slotActions.push(signature)
      regrets.push(new Float64Array(node.actions.length))
      sums.push(new Float64Array(node.actions.length))
      visits.push(0)
      lastVisit.push(0)
    } else if (slotActions[slot] !== signature) {
      throw new Error(`Key ${key} reached with different action sets: ${slotActions[slot]} vs ${signature}`)
    }
    node.slotOf[bucket] = slot
    return slot
  }

  // Per-iteration deal state.
  const board: CardInt[] = [0, 0, 0, 0, 0]
  const alive = new Uint8Array(N)
  const aliveIds = new Int32Array(N)
  let aliveCount = 0
  const bucketTab: Uint8Array[] = [0, 1, 2, 3].map(() => new Uint8Array(N))
  const orderIds = new Int32Array(N)
  const orderA = new Int32Array(N)
  const orderB = new Int32Array(N)
  const sortedReach = new Float64Array(N)
  const groupEnd = new Int32Array(N)
  let groupCount = 0
  const packed = new Float64Array(N)
  const hand7 = [0, 0, 0, 0, 0, 0, 0]
  const cardSum = new Float64Array(DECK_SIZE)
  const deck: number[] = Array.from({ length: DECK_SIZE }, (_, i) => i)
  let weight = 1
  let stamp = 0

  // Scratch per recursion depth. Strategies and accumulators are indexed by
  // bucket (all combos in a bucket share a row), values by combo.
  const B = 256
  interface Scratch {
    stratB: Float64Array
    accR: Float64Array
    accS: Float64Array
    own: Float64Array
    vals: Float64Array
    reach: Float64Array
    slot: Int32Array
  }
  const scratch: Scratch[] = []
  const scratchAt = (depth: number): Scratch => {
    let s = scratch[depth]
    if (!s) {
      s = {
        stratB: new Float64Array(5 * B),
        accR: new Float64Array(5 * B),
        accS: new Float64Array(5 * B),
        own: new Float64Array(B),
        vals: new Float64Array(5 * N),
        reach: new Float64Array(N),
        slot: new Int32Array(B),
      }
      scratch[depth] = s
    }
    return s
  }
  const present: Int32Array[] = [0, 1, 2, 3].map(() => new Int32Array(B))
  const presentCount = [0, 0, 0, 0]

  /**
   * Writes into out[off + c] the value to `hero` of holding combo c, summed
   * over opponent combos weighted by `ro`. rh is hero's own reach (used only
   * for the average strategy).
   */
  const walk = (
    node: PublicNode,
    hero: number,
    ro: Float64Array,
    rh: Float64Array,
    out: Float64Array,
    off: number,
    depth: number,
  ): void => {
    if (node.kind === 'fold') {
      cardSum.fill(0)
      let total = 0
      for (let i = 0; i < aliveCount; i++) {
        const c = aliveIds[i]
        const r = ro[c]
        total += r
        cardSum[COMBO_A[c]] += r
        cardSum[COMBO_B[c]] += r
      }
      const payoff = node.folded === hero ? -node.contributions[hero] : node.contributions[1 - hero]
      for (let i = 0; i < aliveCount; i++) {
        const c = aliveIds[i]
        out[off + c] = payoff * (total - cardSum[COMBO_A[c]] - cardSum[COMBO_B[c]] + ro[c])
      }
      if (opts.probe) opts.probe({ node, hero, board, ro, out, off })
      return
    }
    if (node.kind === 'showdown') {
      const gain = node.contributions[1 - hero]
      const loss = node.contributions[hero]
      // Opponent reach laid out in strength order, so the scans are sequential.
      for (let i = 0; i < aliveCount; i++) sortedReach[i] = ro[orderIds[i]]
      // Ascending: opponent mass strictly weaker than each group.
      cardSum.fill(0)
      let cum = 0
      let start = 0
      for (let g = 0; g < groupCount; g++) {
        const end = groupEnd[g]
        if (end - start === 1) {
          const a = orderA[start]
          const b = orderB[start]
          out[off + orderIds[start]] = gain * (cum - cardSum[a] - cardSum[b])
          const r = sortedReach[start]
          cum += r
          cardSum[a] += r
          cardSum[b] += r
        } else {
          for (let i = start; i < end; i++) {
            out[off + orderIds[i]] = gain * (cum - cardSum[orderA[i]] - cardSum[orderB[i]])
          }
          for (let i = start; i < end; i++) {
            const r = sortedReach[i]
            cum += r
            cardSum[orderA[i]] += r
            cardSum[orderB[i]] += r
          }
        }
        start = end
      }
      // Descending: opponent mass strictly stronger.
      cardSum.fill(0)
      cum = 0
      let end = aliveCount
      for (let g = groupCount - 1; g >= 0; g--) {
        const begin = g === 0 ? 0 : groupEnd[g - 1]
        if (end - begin === 1) {
          const a = orderA[begin]
          const b = orderB[begin]
          out[off + orderIds[begin]] -= loss * (cum - cardSum[a] - cardSum[b])
          const r = sortedReach[begin]
          cum += r
          cardSum[a] += r
          cardSum[b] += r
        } else {
          for (let i = begin; i < end; i++) {
            out[off + orderIds[i]] -= loss * (cum - cardSum[orderA[i]] - cardSum[orderB[i]])
          }
          for (let i = begin; i < end; i++) {
            const r = sortedReach[i]
            cum += r
            cardSum[orderA[i]] += r
            cardSum[orderB[i]] += r
          }
        }
        end = begin
      }
      if (opts.probe) opts.probe({ node, hero, board, ro, out, off })
      return
    }

    // Decision node.
    let oppMass = 0
    for (let i = 0; i < aliveCount; i++) oppMass += ro[aliveIds[i]]
    // Nothing below contributes to hero's value once the opponent cannot be here.
    if (oppMass <= 0) {
      for (let i = 0; i < aliveCount; i++) out[off + aliveIds[i]] = 0
      return
    }

    const nA = node.actions.length
    const s = scratchAt(depth)
    const tab = bucketTab[node.street]
    const list = present[node.street]
    const np = presentCount[node.street]
    for (let k = 0; k < np; k++) {
      const b = list[k]
      const slot = slotFor(node, b)
      s.slot[b] = slot
      const regret = regrets[slot]
      let total = 0
      for (let a = 0; a < nA; a++) total += regret[a]
      if (total > 0) for (let a = 0; a < nA; a++) s.stratB[a * B + b] = regret[a] / total
      else for (let a = 0; a < nA; a++) s.stratB[a * B + b] = 1 / nA
    }

    const reach = s.reach
    if (node.player === hero) {
      for (let i = 0; i < aliveCount; i++) out[off + aliveIds[i]] = 0
      for (let a = 0; a < nA; a++) {
        const row = a * B
        const col = a * N
        for (let i = 0; i < aliveCount; i++) {
          const c = aliveIds[i]
          reach[c] = rh[c] * s.stratB[row + tab[c]]
        }
        walk(node.children[a], hero, ro, reach, s.vals, col, depth + 1)
        for (let i = 0; i < aliveCount; i++) {
          const c = aliveIds[i]
          out[off + c] += s.stratB[row + tab[c]] * s.vals[col + c]
        }
      }
      for (let k = 0; k < np; k++) {
        const b = list[k]
        s.own[b] = 0
        for (let a = 0; a < nA; a++) {
          s.accR[a * B + b] = 0
          s.accS[a * B + b] = 0
        }
      }
      for (let i = 0; i < aliveCount; i++) {
        const c = aliveIds[i]
        const b = tab[c]
        const v = out[off + c]
        const own = rh[c]
        s.own[b] += own
        for (let a = 0; a < nA; a++) {
          s.accR[a * B + b] += s.vals[a * N + c] - v
          s.accS[a * B + b] += own * s.stratB[a * B + b]
        }
      }
      for (let k = 0; k < np; k++) {
        const b = list[k]
        const slot = s.slot[b]
        const regret = regrets[slot]
        const sum = sums[slot]
        for (let a = 0; a < nA; a++) {
          const r = regret[a] + s.accR[a * B + b]
          regret[a] = r > 0 ? r : 0
          sum[a] += weight * s.accS[a * B + b]
        }
        if (s.own[b] > 0 && lastVisit[slot] !== stamp) {
          lastVisit[slot] = stamp
          visits[slot]++
        }
      }
    } else {
      for (let i = 0; i < aliveCount; i++) out[off + aliveIds[i]] = 0
      for (let a = 0; a < nA; a++) {
        const row = a * B
        const col = a * N
        for (let i = 0; i < aliveCount; i++) {
          const c = aliveIds[i]
          reach[c] = ro[c] * s.stratB[row + tab[c]]
        }
        walk(node.children[a], hero, reach, rh, s.vals, col, depth + 1)
        for (let i = 0; i < aliveCount; i++) {
          const c = aliveIds[i]
          out[off + c] += s.vals[col + c]
        }
      }
    }
  }

  /**
   * Partial Fisher-Yates for five cards. The deck keeps its order between
   * iterations, so the board depends on every draw before it: a resumed run
   * replays them all through here.
   */
  const dealBoard = (): void => {
    for (let i = 0; i < 5; i++) {
      const j = i + Math.floor(rng() * (DECK_SIZE - i))
      const t = deck[i]
      deck[i] = deck[j]
      deck[j] = t
      board[i] = deck[i]
    }
  }

  const prepareDeal = (): void => {
    dealBoard()
    const dead = new Uint8Array(DECK_SIZE)
    for (const card of board) dead[card] = 1
    aliveCount = 0
    for (let c = 0; c < N; c++) {
      const ok = !dead[COMBO_A[c]] && !dead[COMBO_B[c]]
      alive[c] = ok ? 1 : 0
      if (ok) aliveIds[aliveCount++] = c
    }
    // Buckets per street.
    for (let i = 0; i < aliveCount; i++) {
      const c = aliveIds[i]
      bucketTab[0][c] = COMBO_CLASS[c]
    }
    for (let street = 1; street <= 3; street++) {
      const visible = board.slice(0, BOARD_SIZE[street])
      for (let i = 0; i < aliveCount; i++) {
        const c = aliveIds[i]
        const a = COMBO_A[c]
        const b = COMBO_B[c]
        // Hole cards that sit on the visible board cannot happen on this
        // street, but they are alive on the full board only if not on it at
        // all, so this never conflicts.
        bucketTab[street][c] = bucketOf([a, b], visible, buckets)
      }
    }
    for (let street = 0; street < 4; street++) {
      const seen = new Uint8Array(B)
      let count = 0
      for (let i = 0; i < aliveCount; i++) {
        const b = bucketTab[street][aliveIds[i]]
        if (!seen[b]) {
          seen[b] = 1
          present[street][count++] = b
        }
      }
      presentCount[street] = count
    }
    // Showdown order.
    for (let k = 0; k < 5; k++) hand7[2 + k] = board[k]
    for (let i = 0; i < aliveCount; i++) {
      const c = aliveIds[i]
      hand7[0] = COMBO_A[c]
      hand7[1] = COMBO_B[c]
      packed[i] = evaluateHand(hand7) * ID_SPACE + c
    }
    const slice = packed.subarray(0, aliveCount)
    slice.sort()
    groupCount = 0
    let prev = -1
    for (let i = 0; i < aliveCount; i++) {
      orderIds[i] = slice[i] % ID_SPACE
      orderA[i] = COMBO_A[orderIds[i]]
      orderB[i] = COMBO_B[orderIds[i]]
      const score = Math.floor(slice[i] / ID_SPACE)
      if (i > 0 && score !== prev) groupEnd[groupCount++] = i
      prev = score
    }
    groupEnd[groupCount++] = aliveCount
  }

  const started = Date.now()
  const rootReachOpp = new Float64Array(N)
  const rootReachHero = new Float64Array(N)
  const rootOut = new Float64Array(N)
  let iteration = 0
  const maxIterations = opts.iterations ?? Infinity
  const maxSeconds = opts.seconds ?? Infinity
  if (!Number.isFinite(maxIterations) && !Number.isFinite(maxSeconds)) throw new Error('Give iterations or seconds')
  if (opts.snapshotEvery !== undefined && !(Number.isInteger(opts.snapshotEvery) && opts.snapshotEvery > 0)) {
    throw new Error('snapshotEvery must be a positive whole number')
  }

  if (opts.resume) {
    const saved = opts.resume
    if (saved.seed !== opts.seed) throw new Error(`Saved run used seed ${saved.seed}, not ${opts.seed}`)
    const { stack, buckets: savedBuckets, betCap } = saved.options
    if (stack !== options.stack || savedBuckets !== buckets || betCap !== options.betCap) {
      throw new Error(`Saved run is for another game: ${JSON.stringify(saved.options)}`)
    }
    if (saved.iteration > maxIterations) {
      throw new Error(`Saved run is already at ${saved.iteration} iterations, past ${maxIterations}`)
    }
    for (let slot = 0; slot < saved.keys.length; slot++) {
      keyToSlot.set(saved.keys[slot], slot)
      slotKeys.push(saved.keys[slot])
      slotActions.push(saved.actions[slot])
      regrets.push(Float64Array.from(saved.regrets[slot]))
      sums.push(Float64Array.from(saved.sums[slot]))
      visits.push(saved.visits[slot])
      lastVisit.push(0)
    }
    for (let i = 0; i < saved.iteration; i++) dealBoard()
    iteration = saved.iteration
    stamp = 2 * iteration
  }

  const snapshot = (): VectorCfrSnapshot => ({
    options: { stack: options.stack, buckets, betCap: options.betCap },
    seed: opts.seed,
    iteration,
    keys: [...slotKeys],
    actions: [...slotActions],
    visits: [...visits],
    regrets: regrets.map((row) => row.slice()),
    sums: sums.map((row) => row.slice()),
  })
  let snapshotAt = -1
  while (iteration < maxIterations && (Date.now() - started) / 1000 < maxSeconds) {
    iteration++
    weight = iteration
    prepareDeal()
    for (let hero = 0; hero < 2; hero++) {
      stamp++
      for (let c = 0; c < N; c++) {
        rootReachOpp[c] = alive[c]
        rootReachHero[c] = alive[c]
      }
      walk(root, hero, rootReachOpp, rootReachHero, rootOut, 0, 0)
    }
    if (opts.onProgress && iteration % 10 === 0) opts.onProgress(iteration, (Date.now() - started) / 1000)
    if (opts.onSnapshot && opts.snapshotEvery && iteration % opts.snapshotEvery === 0) {
      opts.onSnapshot(snapshot())
      snapshotAt = iteration
    }
  }
  if (opts.onSnapshot && snapshotAt !== iteration) opts.onSnapshot(snapshot())

  const strategy = new Map<string, number[]>()
  const visitMap = new Map<string, number>()
  for (let slot = 0; slot < slotKeys.length; slot++) {
    const sum = sums[slot]
    let total = 0
    for (let a = 0; a < sum.length; a++) total += sum[a]
    strategy.set(
      slotKeys[slot],
      Array.from(sum, (v) => (total > 0 ? v / total : 1 / sum.length)),
    )
    visitMap.set(slotKeys[slot], visits[slot])
  }
  return { strategy, visits: visitMap, iterations: iteration }
}

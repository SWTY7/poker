import type { MccfrNode, UpdateRule } from '../types'

const GAMMA = 1.5
const BETA = 0.9
const WMAX = 0.6
const K = 400

interface Track {
  r: number[]
  ema: number[]
  n: number
}

export default function create(): UpdateRule {
  const tracks = new WeakMap<MccfrNode, Track>()
  const get = (node: MccfrNode): Track => {
    let t = tracks.get(node)
    if (!t) {
      t = { r: node.regretSum.map(() => 0), ema: node.regretSum.map(() => 0), n: 0 }
      tracks.set(node, t)
    }
    return t
  }
  const sync = (node: MccfrNode, tr: Track) => {
    const w = WMAX * (tr.n / (tr.n + K))
    for (let i = 0; i < tr.r.length; i++) node.regretSum[i] = Math.max(0, tr.r[i] + w * tr.ema[i])
  }
  return {
    applyRegret(node, actionValues, value) {
      const tr = get(node)
      tr.n++
      for (let i = 0; i < actionValues.length; i++) {
        const inc = actionValues[i] - value
        tr.r[i] = Math.max(0, tr.r[i] + inc)
        tr.ema[i] = BETA * tr.ema[i] + (1 - BETA) * inc
      }
      sync(node, tr)
    },
    accumulateAverage(node, strategy) {
      for (let i = 0; i < strategy.length; i++) node.strategySum[i] += strategy[i]
    },
    afterIteration(nodes, t) {
      const avg = (t / (t + 1)) ** GAMMA
      const pos = t ** 3 / (t ** 3 + 1)
      for (const node of nodes.values()) {
        const tr = get(node)
        for (let i = 0; i < node.strategySum.length; i++) {
          node.strategySum[i] *= avg
          tr.r[i] *= pos
          tr.ema[i] *= pos
        }
        sync(node, tr)
      }
    },
  }
}

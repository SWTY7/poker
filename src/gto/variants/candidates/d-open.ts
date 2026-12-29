import type { UpdateRule } from '../types'
import { createDefaultRule } from '../default'

// CFR+ regrets, but the node exposes regret^P so regret matching is sharper.
const P = 1.75
export default function create(): UpdateRule {
  const rule = createDefaultRule(true)
  const raw = new WeakMap<object, number[]>()
  rule.applyRegret = (node, av, v) => {
    let r = raw.get(node)
    if (!r) raw.set(node, (r = av.map(() => 0)))
    for (let i = 0; i < av.length; i++) {
      r[i] = Math.max(0, r[i] + av[i] - v)
      node.regretSum[i] = r[i] ** P
    }
  }
  return rule
}

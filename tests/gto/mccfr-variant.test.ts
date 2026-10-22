import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { leduc } from '../../src/gto/leduc'
import { kuhn } from '../../src/gto/kuhn'
import { trainMccfr } from '../../src/gto/mccfr'
import { createRng } from '../../src/utils/random'
import { createDefaultRule } from '../../src/gto/variants/default'
import type { UpdateRule } from '../../src/gto/variants/types'

/**
 * Characterization: the golden files pin the exact output of trainMccfr
 * (full-precision doubles via JSON round-trip) so the default update rule
 * stays bit-identical. Regenerate only deliberately: UPDATE_GOLDEN=1.
 */
const GOLDEN_DIR = join(__dirname, 'golden')

function serialize(result: ReturnType<typeof trainMccfr>) {
  return {
    nodeCount: result.nodeCount,
    iterations: result.iterations,
    strategy: [...result.strategy.entries()].sort(([a], [b]) => (a < b ? -1 : 1)),
    weight: [...result.weight.entries()].sort(([a], [b]) => (a < b ? -1 : 1)),
  }
}

function checkGolden(name: string, actual: unknown) {
  const file = join(GOLDEN_DIR, `${name}.json`)
  const text = JSON.stringify(actual)
  if (process.env.UPDATE_GOLDEN) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  expect(existsSync(file)).toBe(true)
  expect(text).toBe(readFileSync(file, 'utf8'))
}

describe('a custom variant is invoked and changes the result', () => {
  it('calls every hook; linear averaging differs from the default', () => {
    let regret = 0
    let average = 0
    const after: number[] = []
    const base = createDefaultRule(false)
    const linear: UpdateRule = {
      applyRegret(node, av, v, it, s) {
        regret++
        base.applyRegret(node, av, v, it, s)
      },
      accumulateAverage(node, strategy, it) {
        average++
        for (let i = 0; i < strategy.length; i++) node.strategySum[i] += it * strategy[i]
      },
      afterIteration(_nodes, it) {
        after.push(it)
      },
    }
    const plain = serialize(trainMccfr(kuhn, 500, { rng: createRng(9) }))
    const custom = serialize(trainMccfr(kuhn, 500, { rng: createRng(9), variant: linear }))
    expect(regret).toBeGreaterThan(0)
    expect(average).toBeGreaterThan(0)
    expect(after).toHaveLength(500)
    expect(after[0]).toBe(1)
    expect(after[499]).toBe(500)
    expect(JSON.stringify(custom.strategy)).not.toBe(JSON.stringify(plain.strategy))
    // Regret rule untouched, so the same nodes are reached.
    expect(custom.nodeCount).toBe(plain.nodeCount)
  })

  it('a rule that mutates the strategy it is handed cannot disturb sampling', () => {
    const base = createDefaultRule(false)
    const vandal: UpdateRule = {
      applyRegret(node, av, v, it, s) {
        base.applyRegret(node, av, v, it, s)
        s.fill(0)
      },
      accumulateAverage(node, s, it) {
        base.accumulateAverage(node, s, it)
        s.fill(0)
      },
    }
    const a = serialize(trainMccfr(kuhn, 500, { rng: createRng(9) }))
    const b = serialize(trainMccfr(kuhn, 500, { rng: createRng(9), variant: vandal }))
    expect(b).toEqual(a)
  })

  it('an explicit default variant equals omitting it', () => {
    const a = serialize(trainMccfr(kuhn, 500, { rng: createRng(9), plus: true }))
    const b = serialize(trainMccfr(kuhn, 500, { rng: createRng(9), variant: createDefaultRule(true) }))
    expect(b).toEqual(a)
  })
})

describe('default update rule is bit-identical to the pre-variant code', () => {
  for (const plus of [false, true]) {
    it(`Kuhn, plus=${plus}`, () => {
      checkGolden(`kuhn-plus-${plus}`, serialize(trainMccfr(kuhn, 3_000, { rng: createRng(123), plus })))
    })
    it(`Leduc, plus=${plus}`, () => {
      checkGolden(`leduc-plus-${plus}`, serialize(trainMccfr(leduc, 2_000, { rng: createRng(456), plus })))
    })
  }
})

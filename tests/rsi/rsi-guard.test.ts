import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findOffenders } from '../../scripts/rsi-guard'

const { frozen, exempt } = JSON.parse(readFileSync('rsi/harness/frozen-paths.json', 'utf8'))

describe('findOffenders', () => {
  it('flags frozen paths', () => {
    const changed = ['rsi/harness/stats.ts', 'src/gto/kuhn.ts', 'tests/gto/leduc.test.ts', 'src/gto/cfr.ts', 'src/ui/App.tsx']
    expect(findOffenders(changed, frozen, exempt)).toEqual(['rsi/harness/stats.ts', 'src/gto/kuhn.ts', 'tests/gto/leduc.test.ts'])
  })
  it('exempts rsi-variants tests', () => {
    expect(findOffenders(['tests/rsi-variants/a.test.ts'], frozen, exempt)).toEqual([])
  })
  it('handles * versus ** and backslashes', () => {
    expect(findOffenders(['a/b/c.ts'], ['a/*.ts'])).toEqual([])
    expect(findOffenders(['a/b/c.ts'], ['a/**'])).toEqual(['a/b/c.ts'])
    expect(findOffenders(['rsi\\harness\\x.ts'], frozen, exempt)).toEqual(['rsi/harness/x.ts'])
  })
  it('returns nothing when nothing changed', () => {
    expect(findOffenders([], frozen, exempt)).toEqual([])
  })
})

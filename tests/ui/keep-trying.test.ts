import { describe, expect, it, vi } from 'vitest'
import { addressOf, freshAddress, keepTrying } from '../../src/ui/keep-trying'

const open = () => new AbortController().signal

describe('keepTrying', () => {
  it('gets the file on the second try when the first is blocked', async () => {
    const load = vi.fn(() => Promise.reject<string>(new Error('blocked')))
    const again = vi.fn(async () => 'strategy')
    const wait = vi.fn(async () => undefined)
    expect(await keepTrying(load, open(), { again: again as never, wait })).toBe('strategy')
    expect(load).toHaveBeenCalledTimes(1)
    expect(again).toHaveBeenCalledWith(load, 1)
    expect(wait).toHaveBeenCalledTimes(1)
  })

  it('does not retry a file that arrives', async () => {
    const again = vi.fn()
    expect(await keepTrying(async () => 'strategy', open(), { again: again as never })).toBe('strategy')
    expect(again).not.toHaveBeenCalled()
  })

  it('waits longer each time, up to a minute, and asks under a new number', async () => {
    let tries = 0
    const waits: number[] = []
    const again = vi.fn(async () => {
      if (++tries < 7) throw new Error('still down')
      return 'strategy'
    })
    const wait = async (ms: number) => void waits.push(ms)
    await keepTrying(() => Promise.reject(new Error('down')), open(), { again: again as never, wait })
    expect(waits).toEqual([2_000, 5_000, 15_000, 30_000, 60_000, 60_000, 60_000])
    expect(again.mock.calls.map((c) => (c as unknown[])[1])).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('stops when the table closes', async () => {
    const table = new AbortController()
    const again = vi.fn()
    const wait = async () => table.abort()
    expect(await keepTrying(() => Promise.reject(new Error('down')), table.signal, { again: again as never, wait })).toBeNull()
    expect(again).not.toHaveBeenCalled()
  })
})

describe('the address of a retry', () => {
  const base = 'https://example.com/poker/assets/index-1.js'
  const written = (source: string) => ({ toString: () => source }) as never

  it('is read from the import as the build writes it', () => {
    expect(addressOf(written('()=>t(()=>import(`./blueprint-10-x.js`),[],import.meta.url)'), base)).toBe(
      'https://example.com/poker/assets/blueprint-10-x.js',
    )
    expect(addressOf(written('() => import("/src/a.json")'), base)).toBe('https://example.com/src/a.json')
    expect(addressOf(written('()=>load()'), base)).toBeNull()
  })

  it('is new each time', () => {
    expect(freshAddress('https://example.com/a.js', 1)).toBe('https://example.com/a.js?retry=1')
    expect(freshAddress('https://example.com/a.js?import', 2)).toBe('https://example.com/a.js?import=&retry=2')
  })
})

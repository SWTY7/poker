import { beforeEach, describe, expect, it } from 'vitest'
import { applyMode, loadMode, LOOK_STORAGE_KEY, MODES, PAGE_COLOR, setMode } from '../../src/game/settings'

class MemoryStorage {
  private store = new Map<string, string>()
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null
  }
  setItem(key: string, value: string) {
    this.store.set(key, value)
  }
  removeItem(key: string) {
    this.store.delete(key)
  }
}

const meta = {
  content: '',
  setAttribute(_: string, value: string) {
    this.content = value
  },
}

beforeEach(() => {
  // @ts-expect-error -- test-only global shim
  globalThis.localStorage = new MemoryStorage()
  // @ts-expect-error -- just enough of a page for applyMode
  globalThis.document = { documentElement: { dataset: {} as Record<string, string> }, querySelector: () => meta }
})

describe('light and dark', () => {
  it('follows the system until you choose', () => {
    expect(loadMode()).toBe('system')
  })

  it('remembers each choice', () => {
    for (const { id } of MODES) {
      setMode(id)
      expect(loadMode()).toBe(id)
    }
  })

  it('puts the mode and the status bar colour on the page', () => {
    for (const mode of ['light', 'dark'] as const) {
      applyMode(mode)
      expect(document.documentElement.dataset.mode).toBe(mode)
      expect(meta.content).toBe(PAGE_COLOR[mode])
    }
  })
})

describe('settings saved before Quiet', () => {
  const old: Record<string, string> = {
    'Classic, dark': JSON.stringify({ theme: 'classic', mode: 'dark' }),
    'Realistic, light': JSON.stringify({ theme: 'realistic', mode: 'light' }),
    'the five-part look': JSON.stringify({ color: 'neon', layout: 'round', font: 'warm', buttons: 'brass', corners: 'soft' }),
    'a string': '"cardroom"',
    'a number': '7',
    null: 'null',
    'broken JSON': '{theme:',
    'an unknown mode': JSON.stringify({ design: 'quiet', mode: 'sepia' }),
  }
  for (const [name, saved] of Object.entries(old)) {
    it(`ignores ${name}, and leaves it alone until you choose`, () => {
      localStorage.setItem(LOOK_STORAGE_KEY, saved)
      localStorage.setItem('poker.theme', 'cardroom')
      expect(loadMode()).toBe('system')
      expect(() => applyMode(loadMode())).not.toThrow()
      expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe(saved)
    })
  }
})

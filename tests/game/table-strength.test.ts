import { beforeEach, describe, expect, it } from 'vitest'
import { CAST, randomizeProfile } from '../../src/ai/psychology/profile'
import {
  DEFAULT_TABLE_STRENGTH,
  TABLE_STRENGTH_KEY,
  loadTableStrength,
  profileAtStrength,
  saveTableStrength,
} from '../../src/game/table-strength'
import { planEvent } from '../../src/game/tour'
import { planTable } from '../../src/game/rivals'
import { createRng } from '../../src/utils/random'

/** A fake localStorage, since these tests run under Node rather than a browser. */
class MemoryStorage {
  private store = new Map<string, string>()
  getItem(key: string) {
    return this.store.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.store.set(key, value)
  }
  removeItem(key: string) {
    this.store.delete(key)
  }
}

beforeEach(() => {
  // @ts-expect-error -- test-only global shim
  globalThis.localStorage = new MemoryStorage()
})

describe('an easy or hard table', () => {
  it('leaves everyone exactly as they are when hard', () => {
    for (const profile of CAST) {
      const before = structuredClone(profile)
      expect(profileAtStrength(profile, 'hard')).toBe(profile)
      expect(profile).toEqual(before)
    }
  })

  it('gives every seat the habits of the first city when easy, and changes nothing else', () => {
    const { habits, curiosity } = planEvent('lisbon', createRng(1))[0].profile
    expect(habits).toBe(1)
    const cash = planTable(5, createRng(2)).map((seat) => seat.profile)
    const quick = CAST.map((profile) => randomizeProfile(profile, createRng(3)))
    for (const profile of [...cash, ...quick]) {
      const before = structuredClone(profile)
      expect(profileAtStrength(profile, 'easy')).toEqual({ ...before, habits, curiosity })
      expect(profile).toEqual(before)
    }
  })
})

describe('the remembered choice', () => {
  it('is hard until someone chooses, so nobody’s game changes by itself', () => {
    expect(DEFAULT_TABLE_STRENGTH).toBe('hard')
    expect(loadTableStrength()).toBe('hard')
  })

  it('comes back as it was saved', () => {
    saveTableStrength('easy')
    expect(loadTableStrength()).toBe('easy')
    saveTableStrength('hard')
    expect(loadTableStrength()).toBe('hard')
  })

  it('is hard again when the saved value makes no sense', () => {
    localStorage.setItem(TABLE_STRENGTH_KEY, 'impossible')
    expect(loadTableStrength()).toBe('hard')
  })
})

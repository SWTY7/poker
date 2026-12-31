import { useSyncExternalStore } from 'react'
import { readJSON, writeJSON } from '../utils/storage'

/**
 * The look, and light or dark, kept on this device. Quiet is the default and
 * follows the system unless the player picks a mode; First Seat is always warm
 * and dark. On the page they are `data-look` and `data-mode` on <html>.
 *
 * Saves from before the Quiet design hold a theme as well, and always a mode
 * the player may never have chosen, so they are ignored: only the shape
 * written here (`{ design: 'quiet', mode, look? }`) counts.
 */
export type ModeChoice = 'system' | 'light' | 'dark'
export type Mode = 'light' | 'dark'

export const MODES: readonly { id: ModeChoice; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
]

export type Look = 'first-seat' | 'quiet'

export const LOOKS: readonly { id: Look; name: string }[] = [
  { id: 'first-seat', name: 'First Seat' },
  { id: 'quiet', name: 'Quiet' },
]

export const LOOK_STORAGE_KEY = 'poker.look'

/** Page background per mode; keep equal to --bg in quiet.css and to index.html. */
export const PAGE_COLOR: Record<Mode, string> = { light: '#fbfbfa', dark: '#141517' }
export const FIRST_SEAT_COLOR = '#120c0a'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function load(): { look: Look; mode: ModeChoice } {
  const saved = readJSON<unknown>(LOOK_STORAGE_KEY, null)
  const { design, mode, look } = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>
  if (design !== 'quiet') return { look: 'quiet', mode: 'system' }
  return {
    look: look === 'first-seat' ? 'first-seat' : 'quiet',
    mode: MODES.find((m) => m.id === mode)?.id ?? 'system',
  }
}

export const loadMode = (): ModeChoice => load().mode
export const loadLook = (): Look => load().look

function systemMode(): Mode {
  return typeof window !== 'undefined' && window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

export function applyMode(choice: ModeChoice, look: Look = loadLook()): void {
  const first = look === 'first-seat'
  const mode = first ? 'dark' : choice === 'system' ? systemMode() : choice
  document.documentElement.dataset.mode = mode
  document.documentElement.dataset.look = look
  document
    .querySelector?.('meta[name="theme-color"]')
    ?.setAttribute('content', first ? FIRST_SEAT_COLOR : PAGE_COLOR[mode])
}

const listeners = new Set<() => void>()

function save(mode: ModeChoice, look: Look): void {
  writeJSON(LOOK_STORAGE_KEY, { design: 'quiet', mode, look })
  applyMode(mode, look)
  listeners.forEach((tell) => tell())
}

/** Shows the choice on the page and remembers it. */
export const setMode = (choice: ModeChoice): void => save(choice, loadLook())
export const setLook = (look: Look): void => save(loadMode(), look)

/** The look on screen now; the component redraws when it changes. */
export function useLook(): Look {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell)
      return () => listeners.delete(tell)
    },
    loadLook,
    () => 'quiet',
  )
}

/** Keeps the page in step when the system switches between light and dark. */
export function watchSystemMode(): void {
  window.matchMedia?.(DARK_QUERY).addEventListener?.('change', () => {
    if (loadMode() === 'system') applyMode('system')
  })
}

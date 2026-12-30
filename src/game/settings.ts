import { readJSON, writeJSON } from '../utils/storage'

/**
 * Light or dark, kept on this device. The app follows the system unless the
 * player picks one. The mode on the page is `data-mode` on <html>.
 *
 * Saves from before the Quiet design hold a theme as well, and always a mode
 * the player may never have chosen, so they are ignored: only the shape
 * written here (`{ design: 'quiet', mode }`) counts.
 */
export type ModeChoice = 'system' | 'light' | 'dark'
export type Mode = 'light' | 'dark'

export const MODES: readonly { id: ModeChoice; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
]

export const LOOK_STORAGE_KEY = 'poker.look'

/** Page background per mode; keep equal to --bg in quiet.css and to index.html. */
export const PAGE_COLOR: Record<Mode, string> = { light: '#fbfbfa', dark: '#141517' }

const DARK_QUERY = '(prefers-color-scheme: dark)'

export function loadMode(): ModeChoice {
  const saved = readJSON<unknown>(LOOK_STORAGE_KEY, null)
  if (!saved || typeof saved !== 'object') return 'system'
  const { design, mode } = saved as { design?: unknown; mode?: unknown }
  if (design !== 'quiet') return 'system'
  return MODES.find((m) => m.id === mode)?.id ?? 'system'
}

function systemMode(): Mode {
  return typeof window !== 'undefined' && window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

export function applyMode(choice: ModeChoice): void {
  const mode = choice === 'system' ? systemMode() : choice
  document.documentElement.dataset.mode = mode
  document.querySelector?.('meta[name="theme-color"]')?.setAttribute('content', PAGE_COLOR[mode])
}

/** Shows the choice on the page and remembers it. */
export function setMode(choice: ModeChoice): void {
  applyMode(choice)
  writeJSON(LOOK_STORAGE_KEY, { design: 'quiet', mode: choice })
}

/** Keeps the page in step when the system switches between light and dark. */
export function watchSystemMode(): void {
  window.matchMedia?.(DARK_QUERY).addEventListener?.('change', () => {
    if (loadMode() === 'system') applyMode('system')
  })
}

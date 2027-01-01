/**
 * Loads a part of the app that is fetched on demand, and tries again until it
 * arrives.
 *
 * Calling a failed `import()` again isn't enough everywhere: some browsers
 * remember the failure for that address and never ask the network again (the
 * Chrome of January 2027 does ask; Vite's troubleshooting page warns of the
 * rest). So every retry asks for the same file under a new address (`?retry=1`).
 */

/** How long to wait before each retry, in ms. The last one repeats. */
const WAITS = [2_000, 5_000, 15_000, 30_000, 60_000]

export type Load<T> = () => Promise<T>

/** The file a `() => import('./file.js')` asks for, as a full address, or null if it can't be told. */
export function addressOf(load: Load<unknown>, base: string): string | null {
  const file = /import\(\s*(["'`])([^"'`]+)\1/.exec(load.toString())?.[2]
  return file ? new URL(file, base).href : null
}

/** `address` under a name the browser hasn't asked for yet. */
export function freshAddress(address: string, attempt: number): string {
  const url = new URL(address)
  url.searchParams.set('retry', String(attempt))
  return url.href
}

function loadAgain<T>(load: Load<T>, attempt: number): Promise<T> {
  const address = addressOf(load, import.meta.url)
  return address ? import(/* @vite-ignore */ freshAddress(address, attempt)) : load()
}

/** Waits `ms`, or less if the device comes back online or the table closes. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      removeEventListener('online', done)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    addEventListener('online', done)
    signal.addEventListener('abort', done)
  })
}

/** Resolves with the loaded file, however many tries it takes, or with null once `signal` aborts. */
export async function keepTrying<T>(
  load: Load<T>,
  signal: AbortSignal,
  { again = loadAgain, wait = pause }: { again?: typeof loadAgain; wait?: typeof pause } = {},
): Promise<T | null> {
  for (let attempt = 0; !signal.aborted; attempt++) {
    try {
      return await (attempt === 0 ? load() : again(load, attempt))
    } catch {
      await wait(WAITS[Math.min(attempt, WAITS.length - 1)], signal)
    }
  }
  return null
}

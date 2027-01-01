/**
 * The full state of a vector CFR+ run between two iterations, and its bytes.
 *
 * Regrets and strategy sums are kept as the exact doubles, because a run that
 * is stopped and resumed has to end with the same strategy as one that never
 * stopped. The random draws are not stored: the seed and the iteration count
 * give them back (see `resume` in vector-cfr.ts).
 *
 * Training only. Nothing the browser loads imports this.
 */
export interface VectorCfrSnapshot {
  options: { stack: number; buckets: number; betCap: number }
  seed: number
  /** Finished iterations. */
  iteration: number
  /** One entry per information set, in the order the run met them. */
  keys: string[]
  /** The action letters of each information set, joined. */
  actions: string[]
  visits: number[]
  regrets: Float64Array[]
  sums: Float64Array[]
}

const FORMAT = 'vector-cfr-1'

/** Layout: header length (4 bytes), JSON header padded to 8 bytes, then every regret row and every sum row. */
export function encodeSnapshot(snapshot: VectorCfrSnapshot): Uint8Array {
  const { regrets, sums, ...rest } = snapshot
  const text = JSON.stringify({ format: FORMAT, ...rest })
  const raw = new TextEncoder().encode(text)
  const headerLength = Math.ceil((raw.length + 4) / 8) * 8 - 4
  const count = regrets.reduce((n, row) => n + row.length, 0)
  const bytes = new Uint8Array(4 + headerLength + 2 * count * 8)
  bytes.fill(32, 4, 4 + headerLength)
  bytes.set(raw, 4)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, headerLength, true)
  let at = 4 + headerLength
  for (const rows of [regrets, sums]) {
    for (const row of rows) {
      for (const value of row) {
        view.setFloat64(at, value, true)
        at += 8
      }
    }
  }
  return bytes
}

export function decodeSnapshot(bytes: Uint8Array): VectorCfrSnapshot {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const headerLength = view.getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headerLength))) as Omit<
    VectorCfrSnapshot,
    'regrets' | 'sums'
  > & { format: string }
  const { format, ...rest } = header
  if (format !== FORMAT) throw new Error(`Not a vector CFR checkpoint: ${format}`)
  const count = rest.actions.reduce((n, letters) => n + letters.length, 0)
  if (bytes.byteLength !== 4 + headerLength + 2 * count * 8) throw new Error('Checkpoint is cut short')
  let at = 4 + headerLength
  const readRows = () =>
    rest.actions.map((letters) => {
      const row = new Float64Array(letters.length)
      for (let i = 0; i < row.length; i++) {
        row[i] = view.getFloat64(at, true)
        at += 8
      }
      return row
    })
  const regrets = readRows()
  const sums = readRows()
  return { ...rest, regrets, sums }
}

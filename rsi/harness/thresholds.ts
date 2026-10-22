/** Frozen promotion protocol. Every number is a placeholder until unit 0e locks it. */

export interface Protocol {
  minMargin: number | null // TODO(0e)
  pairsPerRung: number | null // TODO(0e)
  alpha: number | null // TODO(0e)
  roundBudget: number | null // TODO(0e)
  maxRounds: number | null // TODO(0e)
}

export const PROTOCOL: Protocol = {
  minMargin: null, // TODO(0e)
  pairsPerRung: null, // TODO(0e)
  alpha: null, // TODO(0e)
  roundBudget: null, // TODO(0e)
  maxRounds: null, // TODO(0e)
}

export type LockedProtocol = { [K in keyof Protocol]: number }

/** Returns the protocol; requireLocked defaults to true, so unlocked placeholders throw unless a caller opts out explicitly. With requireLocked, throws if any field is still null. */
export function loadProtocol(requireLocked = true, protocol: Protocol = PROTOCOL): Protocol | LockedProtocol {
  if (requireLocked) {
    const unset = Object.entries(protocol)
      .filter(([, v]) => v === null)
      .map(([k]) => k)
    if (unset.length > 0) throw new Error(`RSI protocol not locked, unset: ${unset.join(', ')}`)
  }
  return protocol
}

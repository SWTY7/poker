/** Frozen statistics helpers for the RSI harness. Pure functions, no dependencies. */

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 erf, abs error < 1.5e-7). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2))
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
  const erf = 1 - poly * Math.exp((-x * x) / 2)
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf)
}

/** Inverse standard normal CDF (Acklam's rational approximation, rel error ~1e-9). */
export function normalInverse(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError(`p must be in (0,1), got ${p}`)
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239]
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572]
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const low = 0.02425
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p))
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  }
  if (p > 1 - low) return -normalInverse(1 - p)
  const q = p - 0.5
  const r = q * q
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
}

/** Wilson score interval for a binomial proportion. */
export function wilsonInterval(successes: number, n: number, z: number): [number, number] {
  if (n <= 0) throw new RangeError('n must be positive')
  const p = successes / n
  const z2 = z * z
  const denom = 1 + z2 / n
  const center = (p + z2 / (2 * n)) / denom
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom
  return [Math.max(0, center - half), Math.min(1, center + half)]
}

export interface PairedDifference {
  mean: number
  se: number
  n: number
}

/** Mean and standard error of A[i] - B[i] over paired samples. */
export function pairedDifference(samplesA: readonly number[], samplesB: readonly number[]): PairedDifference {
  const n = samplesA.length
  if (n !== samplesB.length) throw new RangeError('paired samples must have equal length')
  if (n < 2) throw new RangeError('need at least 2 pairs')
  const diffs = samplesA.map((a, i) => a - samplesB[i])
  const mean = diffs.reduce((s, d) => s + d, 0) / n
  const variance = diffs.reduce((s, d) => s + (d - mean) ** 2, 0) / (n - 1)
  return { mean, se: Math.sqrt(variance / n), n }
}

/** One-sided lower confidence bound: mean - z * se. */
export function ciLowerBound(mean: number, se: number, z: number): number {
  return mean - z * se
}

/** Holm step-down per-rank thresholds alpha/(m-k) for k = 0..m-1 (smallest p-value first). */
export function holmThresholds(m: number, alpha: number): number[] {
  return Array.from({ length: m }, (_, k) => alpha / (m - k))
}

/** Holm-adjusted p-values, returned in the input order. */
export function holmAdjust(pvalues: readonly number[]): number[] {
  const m = pvalues.length
  const order = pvalues.map((p, i) => [p, i] as const).sort((x, y) => x[0] - y[0])
  const adjusted = new Array<number>(m)
  let running = 0
  order.forEach(([p, i], k) => {
    running = Math.max(running, Math.min(1, (m - k) * p))
    adjusted[i] = running
  })
  return adjusted
}

/** Pairs needed so that z * sigma / sqrt(n) <= margin. */
export function requiredPairs(sigma: number, margin: number, z: number): number {
  return Math.ceil(((z * sigma) / margin) ** 2)
}

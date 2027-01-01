/**
 * Logic for the benchmark regression gate (scripts/bench-compare.ts).
 *
 * Like-for-like (#3348): when both summaries carry per-sample timings, only
 * samples present in both are summed, so adding a catalog sample doesn't eat
 * the threshold's headroom. Otherwise the combined totals are compared.
 *
 * Runner speed (#3348): when both summaries also carry `referenceMs`, the
 * current times are first scaled by the reference workload's own change
 * (scripts/lib/bench-reference.ts), which allows a tighter limit on the total
 * and one per sample. Without it, raw times are compared as before.
 */

/** Limit on the total when raw times are compared: runner speed is in the number. */
export const RAW_THRESHOLD_PCT = 75
/** Limit on the total when times are relative to the reference workload. */
export const REFERENCE_THRESHOLD_PCT = 30
/**
 * A single sample fails when it got this many times slower and that added this
 * much of the baseline total. The heaviest sample is ~3% of the total, so the
 * total alone can miss a 10x blowup in one. Clean CI runs reached 2.5x and 3%.
 */
export const SAMPLE_FACTOR = 5
export const SAMPLE_TOTAL_PCT = 5

export interface SampleTiming {
  /** `<category>/<title>`: stable across catalog reorders and additions. */
  key: string
  /** SVG + ASCII render time. */
  ms: number
}

export interface CategoryTiming {
  svgMs: number
  asciiMs: number
}

interface GateSummary {
  svgTotalMs: number
  asciiTotalMs: number
  samples?: SampleTiming[]
  referenceMs?: number
}

export interface Comparison {
  /** `null` when the combined totals were compared instead. */
  samples: { compared: number; added: number; removed: number } | null
  baselineMs: number
  /** Scaled to the baseline runner's speed when `referenceScale` is set. */
  currentMs: number
  deltaPct: number
  /** Baseline / current reference time; `null` when raw times were compared. */
  referenceScale: number | null
  /** Samples over the per-sample limit; always empty for raw times. */
  slowSamples: { key: string; baselineMs: number; currentMs: number }[]
}

/** bench.ts's per-sample rows. A failed render is -1 there and counts as 0, as in the totals. */
export function toSampleTimings(
  results: {
    category: string
    title: string
    svgMs: number
    asciiMs: number
  }[],
): SampleTiming[] {
  return results.map((r) => ({
    key: `${r.category}/${r.title}`,
    ms: Math.max(r.svgMs, 0) + Math.max(r.asciiMs, 0),
  }))
}

// Samples sharing a key (same category and title) are summed.
function byKey(samples: SampleTiming[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const s of samples) out.set(s.key, (out.get(s.key) ?? 0) + s.ms)
  return out
}

export function compareBench(
  baseline: GateSummary,
  current: GateSummary,
): Comparison {
  let samples: Comparison['samples'] = null
  let baselineMs = baseline.svgTotalMs + baseline.asciiTotalMs
  let currentMs = current.svgTotalMs + current.asciiTotalMs
  let referenceScale: number | null = null
  let slowSamples: Comparison['slowSamples'] = []

  if (baseline.samples && current.samples) {
    const before = byKey(baseline.samples)
    const after = byKey(current.samples)
    const shared = [...after.keys()].filter((k) => before.has(k))
    // Nothing shared (e.g. every category renamed) would pass vacuously, so
    // that case keeps the combined totals.
    if (shared.length > 0) {
      samples = {
        compared: shared.length,
        added: after.size - shared.length,
        removed: before.size - shared.length,
      }
      baselineMs = shared.reduce((a, k) => a + before.get(k)!, 0)
      if (baseline.referenceMs && current.referenceMs) {
        const scale = baseline.referenceMs / current.referenceMs
        referenceScale = scale
        for (const k of shared) after.set(k, after.get(k)! * scale)
        slowSamples = shared
          .map((key) => ({
            key,
            baselineMs: before.get(key)!,
            currentMs: after.get(key)!,
          }))
          .filter(
            (s) =>
              s.currentMs > SAMPLE_FACTOR * s.baselineMs &&
              s.currentMs - s.baselineMs >
                (SAMPLE_TOTAL_PCT / 100) * baselineMs,
          )
      }
      currentMs = shared.reduce((a, k) => a + after.get(k)!, 0)
    }
  }

  const deltaPct =
    baselineMs > 0 ? ((currentMs - baselineMs) / baselineMs) * 100 : 0
  return {
    samples,
    baselineMs,
    currentMs,
    deltaPct,
    referenceScale,
    slowSamples,
  }
}

export function fmtMs(ms: number): string {
  return ms.toFixed(1)
}

export function fmtPct(pct: number): string {
  const sign = pct >= 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

/** The gate's line saying what was actually compared. */
export function describeCompared({
  samples,
  baselineMs,
  currentMs,
}: Comparison): string {
  if (!samples) {
    return 'Compared: combined totals (no shared per-sample timings)'
  }
  return `Compared: ${samples.compared} shared samples, ${fmtMs(baselineMs)}ms -> ${fmtMs(currentMs)}ms (${samples.added} new, ${samples.removed} removed, not counted)`
}

/** The gate's line saying whether runner speed was cancelled out. */
export function describeReference({ referenceScale }: Comparison): string {
  return referenceScale === null
    ? 'Reference: none in both summaries, comparing raw times (runner speed not cancelled out)'
    : `Reference: current times scaled by ${referenceScale.toFixed(2)} to the baseline runner's speed`
}

/** The reasons the gate fails, empty when it passes. */
export function gateFailures(
  { deltaPct, slowSamples }: Comparison,
  thresholdPct: number,
): string[] {
  const failures = slowSamples.map(
    (s) =>
      `"${s.key}" went from ${fmtMs(s.baselineMs)}ms to ${fmtMs(s.currentMs)}ms, over the ${SAMPLE_FACTOR}x limit for one sample.`,
  )
  if (deltaPct > thresholdPct) {
    failures.push(
      `render total regressed ${fmtPct(deltaPct)}, exceeding the +${thresholdPct}% threshold.`,
    )
  }
  return failures
}

/** One line per category in either summary, in raw time. */
export function describeCategories(
  baseline: { categories: Record<string, CategoryTiming> },
  current: { categories: Record<string, CategoryTiming> },
): string[] {
  const names = new Set([
    ...Object.keys(baseline.categories),
    ...Object.keys(current.categories),
  ])
  const total = (c?: CategoryTiming) => (c ? c.svgMs + c.asciiMs : 0)
  return [...names].map((name) => {
    const before = total(baseline.categories[name])
    const now = total(current.categories[name])
    const delta = before > 0 ? ((now - before) / before) * 100 : 0
    return `  ${name.padEnd(16)} baseline: ${fmtMs(before).padStart(8)}ms  current: ${fmtMs(now).padStart(8)}ms  ${fmtPct(delta)}`
  })
}

/**
 * Logic for the benchmark regression gate (scripts/bench-compare.ts).
 *
 * Like-for-like (#3348): when both summaries carry per-sample timings, only
 * samples present in both are summed, so adding a catalog sample doesn't eat
 * the threshold's headroom. Otherwise the combined totals are compared.
 */

export interface SampleTiming {
  /** `<category>/<title>`: stable across catalog reorders and additions. */
  key: string
  /** SVG + ASCII render time. */
  ms: number
}

interface GateSummary {
  svgTotalMs: number
  asciiTotalMs: number
  samples?: SampleTiming[]
}

export interface Comparison {
  /** `null` when the combined totals were compared instead. */
  samples: { compared: number; added: number; removed: number } | null
  baselineMs: number
  currentMs: number
  deltaPct: number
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
      currentMs = shared.reduce((a, k) => a + after.get(k)!, 0)
    }
  }

  const deltaPct =
    baselineMs > 0 ? ((currentMs - baselineMs) / baselineMs) * 100 : 0
  return { samples, baselineMs, currentMs, deltaPct }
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

/**
 * Compares a bench.ts JSON summary against the stored baseline
 * (bench-baseline.json) and fails if the render total (of shared samples, see
 * scripts/lib/bench-compare.ts) regressed beyond a threshold.
 *
 * Usage: tsx scripts/bench-compare.ts <current.json> [--baseline=<path>] [--threshold=<pct>]
 *   --baseline   Path to the baseline summary. Defaults to this script's
 *                sibling scripts/bench-baseline.json.
 *   --threshold  Allowed regression, as a percent of the baseline's combined
 *                compared total (SVG + ASCII). Defaults to 30 when both
 *                summaries carry the reference workload's time, so runner
 *                speed cancels out, and to 75 for raw times (#3348 has the
 *                measured noise behind both). The goal is catching an
 *                accidental O(n^2), not micro-tuning. With a reference, one
 *                sample can also fail on its own: see SAMPLE_FACTOR in
 *                scripts/lib/bench-compare.ts.
 *
 * IMPORTANT: bench-baseline.json must be generated on a GitHub Actions
 * runner, never on a local machine — a dev laptop measured roughly 2-2.5x
 * faster than the shared ubuntu-latest runner across every category here,
 * uniformly enough that a locally-generated baseline made every single
 * category look like a regression on the very first real CI run (see the
 * git history of bench-baseline.json for that incident). To refresh the
 * baseline after an intentional perf change: push a commit, let the `bench`
 * CI job run, download its `bench-result` artifact (`gh run download <run-id>
 * --name bench-result`), and commit that file as the new bench-baseline.json.
 * One run can be an outlier, and every later PR is judged against it: re-run
 * the job a few times and commit the run whose (svgTotalMs + asciiTotalMs) /
 * referenceMs is in the middle. The #3348 baseline is the per-sample median
 * of 60 runs. A baseline without `referenceMs` puts the gate back on raw times.
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  compareBench,
  describeCompared,
  describeReference,
  fmtMs,
  fmtPct,
  gateFailures,
  RAW_THRESHOLD_PCT,
  REFERENCE_THRESHOLD_PCT,
  type SampleTiming,
} from './lib/bench-compare.ts'

interface BenchCategorySummary {
  sampleCount: number
  svgMs: number
  asciiMs: number
}

interface BenchSummary {
  generatedAt: string
  sampleCount: number
  svgTotalMs: number
  asciiTotalMs: number
  categories: Record<string, BenchCategorySummary>
  samples?: SampleTiming[]
  referenceMs?: number
}

// `pnpm run <script> -- <args>` forwards the literal `--` separator into this
// script's argv (unlike `npm run`, which strips it) — filter it out so
// `pnpm run bench:compare -- bench-current.json` and
// `pnpm run bench:compare bench-current.json` behave identically regardless
// of which convention the caller reaches for.
const scriptArgs = process.argv.slice(2).filter((a) => a !== '--')

function argValue(flag: string): string | null {
  const arg = scriptArgs.find((a) => a.startsWith(flag))
  return arg ? arg.slice(flag.length) : null
}

const currentPath = scriptArgs.find((a) => !a.startsWith('--'))
if (!currentPath) {
  console.error(
    'Usage: tsx scripts/bench-compare.ts <current.json> [--baseline=<path>] [--threshold=<pct>]',
  )
  process.exit(2)
}

const baselinePath =
  argValue('--baseline=') ??
  fileURLToPath(new URL('./bench-baseline.json', import.meta.url))

async function readSummary(path: string): Promise<BenchSummary> {
  const raw = await readFile(path, 'utf-8')
  return JSON.parse(raw) as BenchSummary
}

const [baseline, current] = await Promise.all([
  readSummary(baselinePath),
  readSummary(currentPath),
])

const baselineTotal = baseline.svgTotalMs + baseline.asciiTotalMs
const currentTotal = current.svgTotalMs + current.asciiTotalMs
const compared = compareBench(baseline, current)
const { deltaPct, referenceScale } = compared
const thresholdPct = Number(
  argValue('--threshold=') ??
    (referenceScale === null ? RAW_THRESHOLD_PCT : REFERENCE_THRESHOLD_PCT),
)

console.log('Benchmark comparison vs bench-baseline.json')
console.log('─'.repeat(60))
console.log(
  `Baseline: ${fmtMs(baselineTotal)}ms (${baseline.sampleCount} samples, ${baseline.generatedAt})`,
)
console.log(
  `Current:  ${fmtMs(currentTotal)}ms (${current.sampleCount} samples, ${current.generatedAt})`,
)
console.log(describeReference(compared))
console.log(describeCompared(compared))
console.log(`Delta:    ${fmtPct(deltaPct)} (threshold: +${thresholdPct}%)`)

console.log('\nBy category (raw times):')
const allCategories = new Set([
  ...Object.keys(baseline.categories),
  ...Object.keys(current.categories),
])
for (const cat of allCategories) {
  const b = baseline.categories[cat]
  const c = current.categories[cat]
  const bTotal = b ? b.svgMs + b.asciiMs : 0
  const cTotal = c ? c.svgMs + c.asciiMs : 0
  const catDelta = bTotal > 0 ? ((cTotal - bTotal) / bTotal) * 100 : 0
  console.log(
    `  ${cat.padEnd(16)} baseline: ${fmtMs(bTotal).padStart(8)}ms  current: ${fmtMs(cTotal).padStart(8)}ms  ${fmtPct(catDelta)}`,
  )
}

const failures = gateFailures(compared, thresholdPct)
if (failures.length > 0) {
  console.error('')
  for (const failure of failures) console.error(`FAIL: ${failure}`)
  console.error(
    'If this regression is expected (e.g. a deliberate feature trade-off), refresh the baseline ' +
      'from a CI run, not a local machine — see the header comment in this file for why.',
  )
  process.exit(1)
}

console.log('\nOK: within threshold.')

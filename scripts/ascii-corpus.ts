/**
 * Corpus check for ASCII flowcharts against mermaid@12.3.0 (see `lib/ascii-corpus.ts`).
 *
 * Usage: tsx scripts/ascii-corpus.ts [--update] [--refresh-mermaid] [--seeds 1-60] [--runs 30] [--dir <folder>]
 *
 *   (no flag)          score every render and compare with <folder>/baseline.json; exit 1 when a render is farther
 *   --update           write the scores as the new baseline
 *   --refresh-mermaid  re-read mermaid's layouts with headless Chromium into <folder>/mermaid-layouts.json
 *                      (needed once, when the mermaid pin moves, and when the corpus changes)
 *
 * <folder> defaults to scripts/corpus. Without --refresh-mermaid no browser is started.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CLASSES,
  compareScores,
  corpus,
  scoreOf,
  slim,
  type Score,
} from './lib/ascii-corpus.ts'
import { measureRealBends } from './lib/ascii-topology.ts'
import {
  oracleLayout,
  startRealMermaid,
  type Layout,
} from './lib/oracle-layout.ts'

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(name)
  return i < 0 ? fallback : (process.argv[i + 1] ?? fallback)
}
const [lo, hi] = arg('--seeds', '1-60').split('-').map(Number)
const seeds = Array.from({ length: hi! - lo! + 1 }, (_, i) => lo! + i)
const list = corpus(seeds, Number(arg('--runs', '30')))
const dir = arg('--dir', 'scripts/corpus')
const layoutsFile = join(dir, 'mermaid-layouts.json')
const baselineFile = join(dir, 'baseline.json')
mkdirSync(dir, { recursive: true })

if (process.argv.includes('--refresh-mermaid')) {
  const session = await startRealMermaid()
  const layouts: Record<string, Layout> = {}
  for (const [i, e] of list.entries())
    layouts[e.key] = slim(await oracleLayout(session, e.source, `c${i}`))
  await session.close()
  writeFileSync(layoutsFile, JSON.stringify(layouts))
  console.log(`mermaid layouts: ${list.length} written to ${layoutsFile}`)
}
if (!existsSync(layoutsFile)) {
  console.error(`${layoutsFile} is missing: run with --refresh-mermaid first`)
  process.exit(2)
}
const layouts = JSON.parse(readFileSync(layoutsFile, 'utf8')) as Record<
  string,
  Layout
>
const scores: Record<string, Score> = {}
const failed: string[] = []
for (const e of list) {
  const layout = layouts[e.key]
  if (!layout) {
    failed.push(`${e.key}: no cached mermaid layout (run --refresh-mermaid)`)
    continue
  }
  try {
    scores[e.key] = scoreOf(
      await measureRealBends(
        e.source,
        undefined as never,
        e.key,
        [],
        async () => layout,
      ),
    )
  } catch (err) {
    failed.push(`${e.key}: ${String(err).slice(0, 100)}`)
  }
}
const total = CLASSES.map((name, i) => {
  const all = Object.values(scores)
  return `${name} ${all.reduce((n, s) => n + s[i]!, 0)} in ${all.filter((s) => s[i]! > 0).length}`
})
console.log(
  `${Object.keys(scores).length} renders scored. Misses and renders with one, per class: ${total.join('; ')}`,
)
for (const f of failed) console.error(`NOT SCORED ${f}`)

if (process.argv.includes('--update')) {
  writeFileSync(baselineFile, `${JSON.stringify(scores)}\n`)
  console.log(`baseline written to ${baselineFile}`)
  process.exit(failed.length ? 1 : 0)
}
if (!existsSync(baselineFile)) {
  console.error(`${baselineFile} is missing: run with --update to create it`)
  process.exit(2)
}
const verdicts = compareScores(
  JSON.parse(readFileSync(baselineFile, 'utf8')) as Record<string, Score>,
  scores,
)
for (const l of verdicts.closer) console.log(`closer  ${l}`)
for (const l of verdicts.farther) console.log(`FARTHER ${l}`)
for (const k of verdicts.unmatched) console.log(`UNMATCHED ${k}`)
console.log(
  `closer ${verdicts.closer.length}, farther ${verdicts.farther.length}, unmatched ${verdicts.unmatched.length}, not scored ${failed.length}` +
    (verdicts.closer.length && !verdicts.farther.length
      ? ' (run with --update to record the closer renders)'
      : ''),
)
process.exit(
  verdicts.farther.length || verdicts.unmatched.length || failed.length ? 1 : 0,
)

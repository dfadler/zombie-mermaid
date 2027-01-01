/**
 * The generated-corpus check for ASCII flowcharts: every source of the property
 * tests' generator, drawn with the layout provider, and flowcharts with a subgraph
 * (`subgraphSources`), drawn with it and without it, scored against
 * mermaid@12.3.0's own layout, one score per render, compared with a baseline. A render is FARTHER from mermaid when it gets worse in a class and no
 * better in that class or a more severe one (`farther`).
 *
 * The gallery gate (`scripts/ascii-topology.ts`) sums over 106 samples; this one
 * keeps each render apart, because a fix that is right on its sample has moved
 * 20 to 70 generated renders at a time and left some of them worse.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import fc from 'fast-check'
import { flowchartArb, subgraphSources } from './flowchart-arb.ts'
import {
  measureRealBends,
  readGrid,
  type Counts,
  type RealCounts,
} from './ascii-topology.ts'
import { oracleLayout, startRealMermaid, type Layout } from './oracle-layout.ts'

/**
 * The classes of a score, most severe first:
 * text lost; an edge hidden along its whole length; two edges sharing a stretch; crossings above mermaid's; an end on
 * another face; port order on a face; straight where mermaid bends (or the
 * reverse); a bend on the other side of its gap's middle; a label against a corner.
 */
export const CLASSES = [
  'lost',
  'hidden',
  'stacked',
  'crossings',
  'faces',
  'ports',
  'shape',
  'side',
  'labels',
] as const

export type Score = number[]

/** What the baseline holds: each render's score, and a fingerprint of its drawing. */
export interface Baseline {
  scores: Record<string, Score>
  drawings: Record<string, string>
}

/** The score of one render: a count of misses per class, in `CLASSES` order. */
export const scoreOf = (c: Counts & RealCounts): Score => [
  c.lostText,
  c.hidden,
  c.stacked,
  Math.max(0, c.crossings - c.realCrossings),
  c.realFaceEnds - c.realFaceOk,
  c.portPairs - c.portOk,
  c.shapes - c.shapeOk,
  c.realBends - c.realBendOk,
  c.labelBad,
]

/**
 * Whether `now` is farther from mermaid than `base`: some class is worse, and
 * neither it nor any more severe class is better. A new crossing is stricter: only
 * an edge that was hidden along its whole length and now shows pays for it (the
 * maintainer's rule), not two edges that stop sharing a stretch. One such edge pays
 * for any number of crossings: brought into view, it may cross several others.
 *
 * Port order is left out of a `bare` render's verdict, both as a loss and as a gain:
 * without a layout engine it is wrong about half the time.
 */
export function farther(base: Score, now: Score, bare = false): boolean {
  const [hidden, crossings] = [
    CLASSES.indexOf('hidden'),
    CLASSES.indexOf('crossings'),
  ]
  if (now[crossings]! > base[crossings]! && now[hidden]! >= base[hidden]!)
    return true
  let better = false
  for (let i = 0; i < CLASSES.length; i++) {
    if (!judged(i, bare)) continue
    if (now[i]! < base[i]!) better = true
    else if (now[i]! > base[i]! && !better) return true
  }
  return false
}

/** Whether class `i` counts towards the verdict of a render. */
const judged = (i: number, bare: boolean): boolean =>
  !(bare && CLASSES[i] === 'ports')

export interface Verdicts {
  farther: string[]
  closer: string[]
  /** Closer, at the price of a new crossing: a hidden edge came into view. Worth a look. */
  traded: string[]
  /**
   * Another score for the same drawing: an edge took another route under the strokes
   * already there, or the measures changed. Nothing a reader sees, so no verdict.
   */
  unseen: string[]
  /** Moved only in a class its verdict leaves out (port order, bare). */
  unjudged: string[]
  /** In the baseline and not scored now, or the reverse: the corpus itself changed. */
  unmatched: string[]
}

/** Every render whose score moved, as a line naming the classes that changed. */
export function compareScores(
  { scores: base, drawings: before }: Baseline,
  { scores: now, drawings: after }: Baseline,
): Verdicts {
  const out: Verdicts = {
    farther: [],
    closer: [],
    traded: [],
    unjudged: [],
    unseen: [],
    unmatched: [],
  }
  const crossings = CLASSES.indexOf('crossings')
  for (const key of new Set([...Object.keys(base), ...Object.keys(now)])) {
    const [a, b] = [base[key], now[key]]
    if (!a || !b) {
      out.unmatched.push(key)
      continue
    }
    const moved = CLASSES.flatMap((name, i) =>
      a[i] === b[i] ? [] : [`${name} ${a[i]}->${b[i]}`],
    )
    if (moved.length === 0) continue
    if (before[key] !== undefined && before[key] === after[key]) {
      out.unseen.push(key)
      continue
    }
    const bare = key.endsWith(':bare')
    if (CLASSES.every((_, i) => a[i] === b[i] || !judged(i, bare))) {
      out.unjudged.push(`${key}: ${moved.join(', ')}`)
      continue
    }
    const verdict = farther(a, b, bare)
      ? 'farther'
      : b[crossings]! > a[crossings]!
        ? 'traded'
        : 'closer'
    out[verdict].push(`${key}: ${moved.join(', ')}`)
  }
  return out
}

export const DIRS = ['TD', 'LR'] as const

/**
 * The corpus: `runs` sources per seed, each in TD and in LR (BT and RL are their
 * mirrors). Keys are `seed:index:dir`.
 */
export function corpus(
  seeds: number[],
  runs: number,
): { key: string; source: string }[] {
  return seeds.flatMap((seed) =>
    fc.sample(flowchartArb, { seed, numRuns: runs }).flatMap((src, i) =>
      DIRS.map((dir) => ({
        key: `${seed}:${i}:${dir}`,
        source: src.replace(/^flowchart \w+/, `flowchart ${dir}`),
      })),
    ),
  )
}

export interface Render {
  key: string
  source: string
  /** Key of its mermaid layout: a source drawn twice has one. */
  layout: string
  /** Drawn without the layout provider. */
  bare: boolean
}

/**
 * Every render of the check, each source with the provider and bare: the corpus
 * (`<seed>:<i>:<dir>`, and `:bare`), then the subgraph sources (`s<n>:<dir>:prov|bare`).
 */
export function renders(
  seeds: number[],
  runs: number,
  subgraphs: number,
): Render[] {
  return [
    ...corpus(seeds, runs).flatMap((e) => [
      { ...e, layout: e.key, bare: false },
      { ...e, key: `${e.key}:bare`, layout: e.key, bare: true },
    ]),
    ...subgraphSources(subgraphs).flatMap((src, i) =>
      DIRS.flatMap((dir) =>
        [false, true].map((bare) => ({
          key: `s${i}:${dir}:${bare ? 'bare' : 'prov'}`,
          source: src.replace(/^flowchart \w+/, `flowchart ${dir}`),
          layout: `s${i}:${dir}`,
          bare,
        })),
      ),
    ),
  ]
}

const round = (n: number): number => Math.round(n * 10) / 10

/** A layout as cached: what the measures read, to a tenth of a pixel. */
export const slim = (l: Layout): Layout => ({
  dir: l.dir,
  nodes: l.nodes.map((n) => ({
    id: n.id,
    x: round(n.x),
    y: round(n.y),
    w: round(n.w),
    h: round(n.h),
    label: '',
  })),
  ...(l.groups && {
    groups: l.groups.map((g) => ({
      id: g.id,
      x: round(g.x),
      y: round(g.y),
      w: round(g.w),
      h: round(g.h),
    })),
  }),
  edges: l.edges.map((e) => ({
    id: e.id,
    from: e.from,
    to: e.to,
    pts: e.pts.map(([x, y]) => [round(x), round(y)] as [number, number]),
  })),
})

const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(file, 'utf8')) as T

/** A layout as the cache holds it: with a fingerprint of the source it is of. */
type Cached = Layout & { src?: string }

const short = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 8)

/** One entry per line, so a diff of the file names each render that changed. */
const byLine = (entries: [string, unknown][]): string =>
  `{\n${entries.map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`

export const readBaseline = (file: string): Baseline => {
  // A file of another shape reads as rows with no score, which the check refuses.
  const rows = Object.entries(
    readJson<Record<string, [Score, string?] | undefined>>(file),
  )
  return {
    scores: Object.fromEntries(rows.map(([k, row]) => [k, row?.[0] as Score])),
    drawings: Object.fromEntries(
      rows.flatMap(([k, row]) => (row?.[1] ? [[k, row[1]]] : [])),
    ),
  }
}

export const writeBaseline = (file: string, b: Baseline): void =>
  writeFileSync(
    file,
    byLine(
      Object.entries(b.scores).map(([k, score]) => [k, [score, b.drawings[k]]]),
    ),
  )

/** The mermaid version the repository pins, which the cached layouts have to be of. */
const pinnedMermaid = (): string => {
  const pkg = readJson<Record<string, Record<string, string> | undefined>>(
    new URL('../../package.json', import.meta.url).pathname,
  )
  return (pkg['devDependencies']?.['mermaid'] ??
    pkg['dependencies']?.['mermaid'])!
}

interface Deps {
  /** The mermaid version to expect, when not the repository's. */
  mermaid?: string
  /** Test seams: the real session and its layouts, a worker, and where lines go. */
  start?: typeof startRealMermaid
  oracle?: typeof oracleLayout
  /** Runs this CLI again with `args`; resolves to its exit code. */
  worker?: (args: string[]) => Promise<number>
  log?: (line: string) => void
}

interface Part {
  layouts: Record<string, Cached>
  scores: Record<string, Score>
  drawings: Record<string, string>
  failed: string[]
}

const forkSelf = (args: string[]): Promise<number> =>
  new Promise((resolve, reject) => {
    // `fork` passes on this process's loader flags, so the worker runs TypeScript too.
    fork(process.argv[1]!, args)
      .on('error', reject)
      .on('exit', (code) => resolve(code ?? 1))
  })

/** mermaid's layout of each of `list`, one browser for all of them. */
async function readLayouts(
  list: Render[],
  deps: Deps,
): Promise<Part['layouts']> {
  const session = await (deps.start ?? startRealMermaid)()
  const out: Part['layouts'] = {}
  for (const [i, e] of list.entries())
    out[e.layout] = {
      ...slim(await (deps.oracle ?? oracleLayout)(session, e.source, `c${i}`)),
      src: short(e.source),
    }
  await session.close()
  return out
}

async function scoreRenders(
  list: Render[],
  layouts: Part['layouts'],
): Promise<Omit<Part, 'layouts'>> {
  const out: Omit<Part, 'layouts'> = {
    scores: {},
    drawings: {},
    failed: [],
  }
  for (const e of list) {
    const layout = layouts[e.layout]
    if (!layout) {
      out.failed.push(
        `${e.key}: no cached mermaid layout (run --refresh-mermaid)`,
      )
      continue
    }
    if (layout.src !== short(e.source)) {
      // The generator or its library changed: the key now names another graph.
      out.failed.push(
        `${e.key}: the cached mermaid layout is of another source (run --refresh-mermaid)`,
      )
      continue
    }
    try {
      // No browser: the cached layout stands in for the session's.
      const c = await measureRealBends(
        e.source,
        undefined as never,
        e.key,
        [],
        async () => layout,
        e.bare,
      )
      if (c.unscored > 0) {
        out.failed.push(
          `${e.key}: the cached mermaid layout lacks the route of ${c.unscored} edge(s) (run --refresh-mermaid)`,
        )
        continue
      }
      out.scores[e.key] = scoreOf(c)
      out.drawings[e.key] = short(c.text)
    } catch (err) {
      out.failed.push(`${e.key}: ${String(err).slice(0, 100)}`)
    }
  }
  return out
}

/**
 * The CLI of `scripts/ascii-corpus.ts`; returns the exit code. 0: every render
 * scores as the baseline says (or moved only in a class its verdict leaves out).
 * 1: a render is farther, unmatched or could not be scored. 2: the cache or the
 * baseline is missing or of another mermaid, or a worker failed. 3: nothing is
 * farther but the baseline is out of date: a render is closer than it records,
 * and would slip back unnoticed until `--update` records it.
 *
 * `--show <key>[,<key>]` draws renders beside mermaid's routes and scores them.
 *
 * With `--jobs` above 1 the list is dealt out to that many processes, each of
 * which runs this with `--part <layouts|scores> --shard <i>/<n> --out <file>`.
 */
export async function runCorpus(
  argv: string[],
  deps: Deps = {},
): Promise<number> {
  const log = deps.log ?? console.log
  const arg = (name: string, fallback: string): string => {
    const i = argv.indexOf(name)
    return i < 0 ? fallback : (argv[i + 1] ?? fallback)
  }
  const [lo, hi] = arg('--seeds', '1-60').split('-').map(Number)
  const seeds = Array.from({ length: hi! - lo! + 1 }, (_, i) => lo! + i)
  const list = renders(
    seeds,
    Number(arg('--runs', '30')),
    Number(arg('--subgraphs', '700')),
  )
  // A subgraph source is drawn twice and laid out once.
  const sources = [...new Map(list.map((e) => [e.layout, e])).values()]
  const dir = arg('--dir', 'scripts/corpus')
  const layoutsFile = join(dir, 'mermaid-layouts.json')
  const baselineFile = join(dir, 'baseline.json')
  const pin = deps.mermaid ?? pinnedMermaid()
  const cached = (): Part['layouts'] => readJson<Part['layouts']>(layoutsFile)

  const part = arg('--part', '')
  if (part) {
    const [i, n] = arg('--shard', '0/1').split('/').map(Number)
    const mine = <T>(l: T[]): T[] => l.filter((_, k) => k % n! === i)
    writeFileSync(
      arg('--out', ''),
      JSON.stringify(
        part === 'layouts'
          ? { layouts: await readLayouts(mine(sources), deps) }
          : await scoreRenders(mine(list), cached()),
      ),
    )
    return 0
  }

  const jobs = Number(
    arg('--jobs', `${Math.min(4, Math.ceil(availableParallelism() / 2))}`),
  )
  const inWorkers = async (name: string): Promise<Part> => {
    const tmp = mkdtempSync(join(tmpdir(), 'ascii-corpus-'))
    try {
      const files = Array.from({ length: jobs }, (_, i) =>
        join(tmp, `${i}.json`),
      )
      const codes = await Promise.all(
        files.map((out, i) =>
          (deps.worker ?? forkSelf)([
            ...argv,
            ...['--part', name, '--shard', `${i}/${jobs}`, '--out', out],
          ]),
        ),
      )
      if (codes.some((c) => c !== 0))
        throw new Error(`a ${name} worker failed (exit ${codes.join(', ')})`)
      const parts = files.map((f) => readJson<Partial<Part>>(f))
      return {
        layouts: Object.assign({}, ...parts.map((p) => p.layouts)),
        scores: Object.assign({}, ...parts.map((p) => p.scores)),
        drawings: Object.assign({}, ...parts.map((p) => p.drawings)),
        failed: parts.flatMap((p) => p.failed ?? []),
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  // Workers finish in any order of keys: written in the list's order, a diff shows only what changed.
  const inOrder = <T>(keys: string[], from: Record<string, T>) =>
    Object.fromEntries(keys.filter((k) => from[k]).map((k) => [k, from[k]!]))

  mkdirSync(dir, { recursive: true })
  let result: Omit<Part, 'layouts'>
  try {
    if (argv.includes('--refresh-mermaid')) {
      const fresh =
        jobs > 1
          ? (await inWorkers('layouts')).layouts
          : await readLayouts(sources, deps)
      const keys = sources.map((e) => e.layout)
      writeFileSync(
        layoutsFile,
        byLine([['_mermaid', pin], ...Object.entries(inOrder(keys, fresh))]),
      )
      log(`mermaid layouts: ${keys.length} written to ${layoutsFile}`)
    }
    if (!existsSync(layoutsFile)) {
      log(`${layoutsFile} is missing: run with --refresh-mermaid first`)
      return 2
    }
    const of = readJson<{ _mermaid?: string }>(layoutsFile)._mermaid
    if (of !== pin) {
      log(
        `${layoutsFile} is of mermaid ${of}, the repository pins ${pin}: run with --refresh-mermaid --update`,
      )
      return 2
    }
    const shown = arg('--show', '')
    if (shown)
      return await show(shown.split(','), list, cached(), baselineFile, log)
    result =
      jobs > 1 ? await inWorkers('scores') : await scoreRenders(list, cached())
  } catch (err) {
    log(String(err))
    return 2
  }
  const { failed } = result
  const keys = list.map((e) => e.key)
  const now: Baseline = {
    scores: inOrder(keys, result.scores),
    drawings: inOrder(keys, result.drawings),
  }
  const { scores } = now
  const all = Object.values(scores)
  const totals = CLASSES.map(
    (name, i) =>
      `${name} ${all.reduce((n, s) => n + s[i]!, 0)} in ${all.filter((s) => s[i]! > 0).length}`,
  )
  log(
    `${all.length} renders scored. Misses and renders with one, per class: ${totals.join('; ')}`,
  )
  for (const f of failed) log(`NOT SCORED ${f}`)

  if (argv.includes('--update')) {
    if (failed.length) {
      log('baseline not written: every render has to be scored')
      return 1
    }
    writeBaseline(baselineFile, now)
    log(`baseline written to ${baselineFile}`)
    return 0
  }
  if (!existsSync(baselineFile)) {
    log(`${baselineFile} is missing: run with --update to create it`)
    return 2
  }
  const base = readBaseline(baselineFile)
  // A score of another length would be compared class against the wrong class.
  const rows = Object.values(base.scores)
  if (!rows.length || rows.some((r) => r?.length !== CLASSES.length)) {
    log(
      `${baselineFile} is of another score format: run with --update on the revision to compare with`,
    )
    return 2
  }
  const verdicts = compareScores(base, now)
  for (const l of verdicts.closer) log(`closer  ${l}`)
  for (const l of verdicts.unjudged) log(`no verdict ${l}`)
  for (const l of verdicts.traded) log(`TRADED  ${l}`)
  for (const l of verdicts.farther) log(`FARTHER ${l}`)
  for (const k of verdicts.unmatched) log(`UNMATCHED ${k}`)
  const stale = verdicts.closer.length + verdicts.traded.length
  log(
    `closer ${verdicts.closer.length}, traded for a crossing ${verdicts.traded.length}, farther ${verdicts.farther.length}, same drawing rescored ${verdicts.unseen.length}, unmatched ${verdicts.unmatched.length}, not scored ${failed.length}`,
  )
  const record = `pnpm run corpus:check --update, and commit ${baselineFile}: its diff names each render`
  if (verdicts.farther.length) {
    log(
      `\n${verdicts.farther.length} render(s) are farther from mermaid; each line above names one and what got worse.\n` +
        `  See it drawn:  pnpm run corpus:check --show <key>   (run it on main too, to compare)\n` +
        `  If it is meant to be so:  ${record}.`,
    )
  } else if (stale && !failed.length && !verdicts.unmatched.length) {
    log(
      `\nThe baseline is out of date: ${stale} render(s) are closer than it records, and could slip back unnoticed.\n` +
        `  Record them:  ${record}.`,
    )
    return 3
  }
  return verdicts.farther.length || verdicts.unmatched.length || failed.length
    ? 1
    : 0
}

/** `--show`: each named render, mermaid's routes for it, and its score. */
async function show(
  keys: string[],
  list: Render[],
  layouts: Part['layouts'],
  baselineFile: string,
  log: (line: string) => void,
): Promise<number> {
  const base = existsSync(baselineFile) ? readBaseline(baselineFile).scores : {}
  const named = (s?: Score): string =>
    s ? CLASSES.map((c, i) => `${c} ${s[i]}`).join(', ') : 'none'
  for (const key of keys) {
    const e = list.find((o) => o.key === key)
    if (!e) {
      log(`${key}: no such render`)
      return 2
    }
    const layout = layouts[e.layout]
    log(`\n## ${key}${e.bare ? ' (drawn without the layout provider)' : ''}`)
    log(e.source)
    log(readGrid(e.source, e.bare).text)
    log('mermaid routes (px, y down):')
    for (const r of layout?.edges ?? [])
      log(
        `  ${r.from} -> ${r.to}: ${r.pts.map((p) => `(${p.join(',')})`).join(' ')}`,
      )
    const { scores, failed } = await scoreRenders([e], layouts)
    if (failed.length) {
      for (const f of failed) log(`NOT SCORED ${f}`)
      return 1
    }
    log(`misses now:      ${named(scores[key])}`)
    log(`misses baseline: ${named(base[key])}`)
  }
  return 0
}

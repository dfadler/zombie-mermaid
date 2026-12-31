/**
 * The generated-corpus check for ASCII flowcharts: every source of the property
 * tests' generator, drawn with the layout provider and scored against
 * mermaid@12.3.0's own layout, one score per render, compared with a committed
 * baseline. A render is FARTHER from mermaid when it gets worse in a class and no
 * better in that class or a more severe one (`farther`).
 *
 * The gallery gate (`scripts/ascii-topology.ts`) sums over 106 samples; this one
 * keeps each render apart, because a fix that is right on its sample has moved
 * 20 to 70 generated renders at a time and left some of them worse.
 */
import fc from 'fast-check'
import { flowchartArb } from './flowchart-arb.ts'
import type { Counts, RealCounts } from './ascii-topology.ts'
import type { Layout } from './oracle-layout.ts'

/**
 * The classes of a score, most severe first:
 * text lost; an edge hidden under another; crossings above mermaid's; an end on
 * another face; port order on a face; straight where mermaid bends (or the
 * reverse); a bend on the other side of its gap's middle; a label against a corner.
 */
export const CLASSES = [
  'lost',
  'stacked',
  'crossings',
  'faces',
  'ports',
  'shape',
  'side',
  'labels',
] as const

export type Score = number[]

/** The score of one render: a count of misses per class, in `CLASSES` order. */
export const scoreOf = (c: Counts & RealCounts): Score => [
  c.lostText,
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
 * neither it nor any more severe class is better. So a hidden edge traded for a
 * visible crossing is closer, and a new crossing with nothing gained above it
 * is farther.
 */
export function farther(base: Score, now: Score): boolean {
  let better = false
  for (let i = 0; i < CLASSES.length; i++) {
    if (now[i]! < base[i]!) better = true
    else if (now[i]! > base[i]! && !better) return true
  }
  return false
}

export interface Verdicts {
  farther: string[]
  closer: string[]
  /** In the baseline and not scored now, or the reverse: the corpus itself changed. */
  unmatched: string[]
}

/** Every render whose score moved, as a line naming the classes that changed. */
export function compareScores(
  base: Record<string, Score>,
  now: Record<string, Score>,
): Verdicts {
  const out: Verdicts = { farther: [], closer: [], unmatched: [] }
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
    out[farther(a, b) ? 'farther' : 'closer'].push(
      `${key}: ${moved.join(', ')}`,
    )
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
  edges: l.edges.map((e) => ({
    id: e.id,
    from: e.from,
    to: e.to,
    pts: e.pts.map(([x, y]) => [round(x), round(y)] as [number, number]),
  })),
})

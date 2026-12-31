/**
 * #3310 case 2: the middle sibling of a cluster-exit fan is not always straight.
 * Where the target sits off the cluster's middle, mermaid@12.3.0 steps it across
 * by a few px (`Five Cluster Exit Siblings` #3: 6.3 px at 0.70 of the gap; the
 * issue's case 2 third edge: 7.1 px at 0.32, then 5 px). The provider withholds
 * such a run from `bend` (under `MIN_FAN_RUN`), so it gives `steps`, and the fan
 * draws a one-row step by moving the exit a row. `Nine`'s 1.9 and 3.3 px stay
 * straight: under half a row. Without a provider there are no hints and no fan.
 * (SVG draws the jog already; its snapshots are in ascii-cluster-fan-2886.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { samples } from '../samples/samples-data.ts'
import {
  asciiLayoutProvider,
  buildHints,
  stepsOf,
} from '../src/ascii-layout-provider.ts'
import { readGrid } from '../scripts/lib/ascii-topology.ts'

const withHints = <T>(run: () => T): T => {
  registerAsciiLayout(asciiLayoutProvider)
  try {
    return run()
  } finally {
    registerAsciiLayout(undefined)
  }
}

const sample = (name: string, dir: string): string =>
  samples
    .find((s) => s.title.includes(name))!
    .source.replace(/^(\s*flowchart)\s+\w+/, `$1 ${dir}`)

const fan = (dir: string, edges: string): string =>
  `flowchart ${dir}\n  subgraph S [Cluster]\n    a\n  end\n${edges}`

const CASE_2 = `  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S -->|other| U`

// The target below the cluster's middle: the middle sibling steps up the canvas.
const UPWARD = `  Start --> S
  S -->|other| U
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|4| T
  S -->|5| T`

const toT = (src: string, hints: boolean) => {
  const read = () => readGrid(src).edges.filter((e) => e.to === 'T')
  return hints ? withHints(read) : read()
}

describe('stepsOf (AsciiEdgeHint.steps)', () => {
  const pts = (...p: [number, number][]) => p.map(([x, y]) => ({ x, y }))

  it('gives each cross-axis run of half a row or more its place and size', () => {
    // Five #3, our layout: 5.7 px down at 0.70.
    const five = stepsOf(
      pts([432, 141.8], [574, 141.8], [574, 147.5], [634, 147.5]),
      true,
      8,
    )
    expect(five).toHaveLength(1)
    expect(five[0]!.at).toBeCloseTo(0.7, 2)
    expect(five[0]!.rows).toBe(1)
    // A bump and back: 16.5 px down, 16.1 px up.
    const bump = stepsOf(
      pts(
        [432, 171],
        [512, 171],
        [512, 187.5],
        [594, 187.5],
        [594, 171.4],
        [654, 171.4],
      ),
      true,
      8,
    )
    expect(bump.map((s) => s.rows)).toEqual([2, -2])
  })

  it('leaves out a step under half a row', () => {
    // Nine #5: 1.9 px up, 3.3 px down.
    expect(
      stepsOf(
        pts(
          [432, 234.4],
          [532, 234.4],
          [532, 232.5],
          [614, 232.5],
          [614, 235.8],
          [714, 235.8],
        ),
        true,
        8,
      ),
    ).toEqual([])
  })

  it('reads a vertical flow along y and has nothing for a route with no flow span', () => {
    expect(
      stepsOf(pts([10, 0], [10, 40], [16, 40], [16, 100]), false, 8),
    ).toEqual([{ at: 0.4, rows: 1 }])
    expect(stepsOf(pts([0, 0], [0, 30]), true, 8)).toEqual([])
  })

  it('is in the hints only when a run threshold is set (a graph with a fan)', () => {
    const boxes = [
      { id: 'A', cx: 50, cy: 50, w: 100, h: 40 },
      { id: 'B', cx: 350, cy: 56, w: 100, h: 40 },
    ]
    const paths = [
      {
        from: 'A',
        to: 'B',
        points: pts([100, 50], [240, 50], [240, 56], [300, 56]),
      },
    ]
    expect(buildHints(boxes, paths, 'LR').edges[0]).not.toHaveProperty('steps')
    const hinted = buildHints(boxes, paths, 'LR', [], 8).edges[0]!
    expect(hinted.bend).toBeUndefined()
    expect(hinted.steps).toEqual([{ at: 0.7, rows: 1 }])
  })
})

describe('a fan’s middle sibling takes a one-row step where mermaid steps it (#3310)', () => {
  for (const dir of ['LR', 'RL']) {
    it(`Five ${dir}: one step beside the target, as real's 0.70`, () => {
      const edges = toT(sample('Five Cluster Exit', dir), true)
      expect(edges[2]!.runs).toHaveLength(1)
      expect(edges[2]!.runs![0]!.at).toBeGreaterThan(0.55)
      expect(edges[2]!.runs![0]!.len).toBe(1)
      // Every sibling still ends on a cell of its own.
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(5)
    })

    it(`case 2 ${dir}: the third edge is a stair of two one-row steps, as real's 0.32 and 0.76`, () => {
      const edges = toT(fan(dir, CASE_2), true)
      // Real: 7.1 px at 0.32, then 5 px at 0.76.
      expect(edges[2]!.runs!.map((r) => r.len)).toEqual([1, 1])
      expect(edges[2]!.runs![0]!.at).toBeLessThan(0.45)
      expect(edges[2]!.runs![1]!.at).toBeGreaterThan(0.55)
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(5)
    })

    it(`case 2 ${dir}: every exit moves with the stair, none shares a row`, () => {
      const text = withHints(() =>
        renderMermaidASCII(fan(dir, CASE_2), { colorMode: 'none' }),
      )
      // Six strokes leave the wall two rows apart (`other` moves with the fan),
      // but for the fifth, a row further on: its second leg is the longer, as
      // mermaid's is (#3238). Nothing crosses.
      const lines = text.split('\n')
      const title = lines.findIndex((l) => l.includes('Cluster'))
      const at = lines[title]!.indexOf('Cluster')
      // The frame's wall on the flow side: right of the title in LR, left in RL.
      const wallAt = dir === 'LR' ? at + 'Cluster'.length : at - 1
      const tee = dir === 'LR' ? '├' : '┤'
      const rows = lines.flatMap((l, i) => (l[wallAt] === tee ? [i] : []))
      expect(rows).toHaveLength(6)
      expect(rows.slice(1).map((r, i) => r - rows[i]!)).toEqual([2, 2, 2, 3, 2])
      expect(text).not.toContain('┼')
      expect(text.match(/[►◄]/g)).toHaveLength(6)
    })

    it(`case 2 ${dir} with the other exit first: the stair steps up the canvas, the exits move down`, () => {
      const edges = toT(
        fan(
          dir,
          `  S -->|other| U
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T`,
        ),
        true,
      )
      // The mirror of case 2: the third is the stair, the second the bump whose rise is longer.
      expect(edges[2]!.runs!.map((r) => r.len)).toEqual([1, 1])
      expect(edges[1]!.runs!.map((r) => r.len)).toEqual([3, 2])
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(5)
    })

    it(`case 2 ${dir} without a provider: no hints, so no stair and no moved exits`, () => {
      const bare = renderMermaidASCII(fan(dir, CASE_2), { colorMode: 'none' })
      const hinted = withHints(() =>
        renderMermaidASCII(fan(dir, CASE_2), { colorMode: 'none' }),
      )
      expect(bare).not.toEqual(hinted)
      // The bare grid has no fan: the siblings share a bus into T.
      expect(bare.match(/[►◄]/g)!.length).toBeLessThan(6)
    })

    it(`Nine ${dir}: the middle sibling stays straight (1.9 and 3.3 px)`, () => {
      const edges = toT(sample('Nine Cluster Exit', dir), true)
      expect(edges[4]!.runs).toBeUndefined()
    })

    it(`Five ${dir} without a layout provider: no fan, every end on its own cell`, () => {
      const edges = toT(sample('Five Cluster Exit', dir), false)
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(5)
      const text = renderMermaidASCII(sample('Five Cluster Exit', dir), {
        colorMode: 'none',
      })
      for (const label of ['1', '2', '3', '4', '5', 'other'])
        expect(text).toContain(label)
    })
  }

  it('Five LR: the exit leaves a row up, the label on the long run, and the corners turn down', () => {
    const rows = withHints(() =>
      renderMermaidASCII(sample('Five Cluster Exit', 'LR'), {
        colorMode: 'none',
      }),
    ).split('\n')
    const exit = rows.findIndex((r) => /├─+3─+┐/.test(r))
    expect(exit).toBeGreaterThan(0)
    expect(rows[exit + 1]).toMatch(/│ +└─+►│/)
    // The step's two corners share a column.
    expect(rows[exit]!.indexOf('┐')).toBe(rows[exit + 1]!.indexOf('└'))
  })

  it('a target below the cluster’s middle: the step goes up the canvas', () => {
    const rows = withHints(() =>
      renderMermaidASCII(fan('LR', UPWARD), { colorMode: 'none' }),
    ).split('\n')
    const exit = rows.findIndex((r) => /├─+3─+┘/.test(r))
    expect(exit).toBeGreaterThan(0)
    expect(rows[exit - 1]).toMatch(/┌─+►│/)
    expect(rows[exit]!.indexOf('┘')).toBe(rows[exit - 1]!.indexOf('┌'))
  })

  it('a labelled step beside the cluster has its label on the long run', () => {
    // The layout puts a labelled middle edge's step beside the target, so move it.
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        for (const e of hints.edges)
          if (e.steps?.length === 1) e.steps[0]!.at = 0.3
        return hints
      },
    })
    let rows: string[]
    try {
      rows = renderMermaidASCII(sample('Five Cluster Exit', 'LR'), {
        colorMode: 'none',
      }).split('\n')
    } finally {
      registerAsciiLayout(undefined)
    }
    const exit = rows.findIndex((r) => /├─+┐ /.test(r) && !/\d/.test(r))
    expect(exit).toBeGreaterThan(0)
    expect(rows[exit + 1]).toMatch(/│ +└─+3─+►│/)
  })

  it('draws the step in plain ASCII too', () => {
    const text = withHints(() =>
      renderMermaidASCII(sample('Five Cluster Exit', 'LR'), {
        colorMode: 'none',
        useAscii: true,
      }),
    )
    expect(text).toMatch(/\+-+3-+\+ .*\n.*\| +\+-+>\|/)
  })
})

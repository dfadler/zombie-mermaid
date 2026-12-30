/**
 * #3233: a top-to-bottom cluster-exit fan. mermaid@12.3.0 gives every exit of the
 * cluster its own port and steps each sibling across by 5 to 50 px, siblings ELK
 * bends at one height sharing a row (`Five`: #1, #3 and #4 at 0.68, #2 at 0.16,
 * #5 at 0.84, `other` from a sixth port at 0.16). The grid drew a staircase, a row
 * per sibling. With the provider's hints each sibling is now a stroke from its own
 * port with one-column steps on shared rows; without a provider nothing changes.
 * (SVG and ASCII snapshots of these are in ascii-cluster-fan-2886.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import {
  labelsApart,
  stairMoves,
  stairsClash,
} from '../packages/ascii-renderer/src/cluster-fans.ts'
import { samples } from '../samples/samples-data.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'
import { readGrid } from '../scripts/lib/ascii-topology.ts'

const withHints = <T>(run: () => T): T => {
  registerAsciiLayout(asciiLayoutProvider)
  try {
    return run()
  } finally {
    registerAsciiLayout(undefined)
  }
}

const sample = (name: string, dir: 'TD' | 'BT'): string =>
  samples
    .find((s) => s.title.includes(name))!
    .source.replace(/^(\s*flowchart)\s+\w+/, `$1 ${dir}`)

const draw = (src: string, hints = true): string[] => {
  const run = () => renderMermaidASCII(src, { colorMode: 'none' }).split('\n')
  return hints ? withHints(run) : run()
}

/** The drawn rows from the cluster's bottom wall to the arrowheads. */
const fanRows = (lines: string[]): string[] => {
  const wall = lines.findIndex((l) => l.startsWith('└') && l.includes('┬'))
  const tips = lines.findIndex((l, i) => i > wall && l.includes('▼'))
  return lines.slice(wall, tips + 1).map((l) => l.trimEnd())
}

/** Each sibling's drawn steps: [place along the gap, columns]. */
/** `readGrid` registers the provider itself. */
const steps = (src: string): [number, number][][] =>
  withHints(() =>
    readGrid(src)
      .edges.filter((e) => e.from === 'S' && e.to === 'T')
      .map((e) =>
        (e.runs ?? []).map((r): [number, number] => [
          Math.round(r.at * 100) / 100,
          r.len,
        ]),
      ),
  )

describe('stairMoves: a route as one-column steps', () => {
  it('moves one column for one step, whatever its size', () => {
    expect(stairMoves([{ at: 0.68, rows: -1 }])).toEqual([{ at: 0.68, dx: -1 }])
    expect(stairMoves([{ at: 0.84, rows: 3 }])).toEqual([{ at: 0.84, dx: 1 }])
  })

  it('moves two columns on the side an out-and-back route ends on', () => {
    // Six #1: 25 px left at 0.11, 14 px back at 0.67.
    expect(
      stairMoves([
        { at: 0.11, rows: -3 },
        { at: 0.67, rows: 2 },
      ]),
    ).toEqual([
      { at: 0.11, dx: -2 },
      { at: 0.67, dx: 1 },
    ])
    // Six #5: 14 px right at 0.33, 40 px left at 0.78.
    expect(
      stairMoves([
        { at: 0.33, rows: 2 },
        { at: 0.78, rows: -5 },
      ]),
    ).toEqual([
      { at: 0.33, dx: 1 },
      { at: 0.78, dx: -2 },
    ])
  })

  it('moves a column each way where the route ends under its exit', () => {
    expect(
      stairMoves([
        { at: 0.1, rows: -4 },
        { at: 0.8, rows: 4 },
      ]),
    ).toEqual([
      { at: 0.1, dx: -1 },
      { at: 0.8, dx: 1 },
    ])
  })

  it('keeps the larger of two steps one way', () => {
    expect(
      stairMoves([
        { at: 0.33, rows: -2 },
        { at: 0.67, rows: -1 },
      ]),
    ).toEqual([{ at: 0.33, dx: -1 }])
    expect(
      stairMoves([
        { at: 0.33, rows: 1 },
        { at: 0.67, rows: 2 },
      ]),
    ).toEqual([{ at: 0.67, dx: 1 }])
  })

  it('is straight for no steps and gives up on three turns', () => {
    expect(stairMoves([])).toEqual([])
    expect(
      stairMoves([
        { at: 0.2, rows: -1 },
        { at: 0.5, rows: 1 },
        { at: 0.8, rows: -1 },
      ]),
    ).toBeNull()
  })
})

describe('stairsClash: strokes that would share a cell', () => {
  const edge = {} as never
  const ats = [0.2, 0.7]

  it('lets neighbours step on one row', () => {
    expect(
      stairsClash(
        [
          { edge, port: 0, moves: [{ at: 0.7, dx: -1 }] },
          { edge, port: 2, moves: [{ at: 0.7, dx: -1 }] },
          { edge, port: 4, moves: [{ at: 0.2, dx: 0 }], away: 1 },
        ],
        ats,
      ),
    ).toBe(false)
  })

  it('finds two siblings that end on one column', () => {
    expect(
      stairsClash(
        [
          { edge, port: 0, moves: [{ at: 0.2, dx: 1 }] },
          { edge, port: 2, moves: [{ at: 0.7, dx: -1 }] },
        ],
        ats,
      ),
    ).toBe(true)
  })

  it('finds another exit that runs across a sibling', () => {
    expect(
      stairsClash(
        [
          { edge, port: 0, moves: [{ at: 0.2, dx: 0 }], away: 1 },
          { edge, port: 2, moves: [] },
        ],
        ats,
      ),
    ).toBe(true)
  })
})

describe('labelsApart: the siblings\u2019 labels on their shared row', () => {
  const labelled = (text: string) => ({ text }) as never
  const stair = (text: string, port: number, dx = 0) => ({
    edge: labelled(text),
    port,
    moves: dx ? [{ at: 0.2, dx }] : [],
  })

  it('holds for labels a cell apart, and for one moved by a step past the middle', () => {
    expect(labelsApart([stair('yes', -4), stair('why', 0)])).toBe(true)
    expect(
      labelsApart([
        { edge: labelled('yes'), port: -4, moves: [{ at: 0.7, dx: 1 }] },
        stair('why', 0),
      ]),
    ).toBe(true)
  })

  it('fails where a step beside the cluster brings a label against its neighbour', () => {
    // `yes` at -3 covers -4..-2, `why` at 0 covers -1..1: no cell between.
    expect(labelsApart([stair('yes', -4, 1), stair('why', 0)])).toBe(false)
  })

  it('ignores an unlabelled sibling and another exit of the cluster', () => {
    expect(
      labelsApart([
        stair('yes', -4, 1),
        stair('', -2),
        { edge: labelled('other'), port: -1, moves: [], away: 1 },
        stair('why', 2),
      ]),
    ).toBe(true)
  })
})

describe('TD cluster-exit fan: one-column steps on shared rows (#3233)', () => {
  it('Five TD: #1, #3 and #4 step on one row, #2 below the wall, #5 on the last row; `other` has its own port', () => {
    expect(fanRows(draw(sample('Five Cluster Exit', 'TD')))).toEqual([
      '└───┬──┬──┬──┬──┬──┬──┘',
      '    │ ┌┘  │  │  │  └──────────┐',
      '    │ │   │  │  │             │',
      '    1 2   3  4  5             │',
      '    │ │   │  │  │             │',
      '   ┌┘ │  ┌┘ ┌┘  │           other',
      '   │  │  │  │  ┌┘             │',
      '   │  │  │  │  │              │',
      '   ▼  ▼  ▼  ▼  ▼              ▼',
    ])
  })

  it('Five TD and BT: each sibling bends on the side of the gap mermaid bends it (0.68, 0.16, 0.68, 0.68, 0.84)', () => {
    for (const dir of ['TD', 'BT'] as const) {
      const s = steps(sample('Five Cluster Exit', dir))
      expect(s.map((r) => r.length)).toEqual([1, 1, 1, 1, 1])
      expect(s.map((r) => r[0]![1])).toEqual([1, 1, 1, 1, 1])
      const at = s.map((r) => r[0]![0])
      expect(at[1]).toBeLessThan(0.5)
      expect(at[0]).toBeGreaterThan(0.5)
      // One row for the three mermaid bends at 0.68, a later one for #5.
      expect(at[2]).toBe(at[0])
      expect(at[3]).toBe(at[0])
      expect(at[4]).toBeGreaterThan(at[0]!)
    }
  })

  it('Six TD: the outer siblings step out beside the cluster and back beside the target', () => {
    const s = steps(sample('Six Cluster Exit', 'TD'))
    // Real: #1 25 px at 0.11 then 14 px back; #5 14 px at 0.33 then 40 px back.
    expect(s.map((r) => r.map(([, len]) => len))).toEqual([
      [2, 1],
      [2, 1],
      [1],
      [1],
      [1, 2],
      [1, 2],
    ])
    expect(s[0]![0]![0]).toBeLessThan(s[1]![0]![0])
    expect(s[2]![0]![0]).toBeLessThan(0.5)
    expect(s[3]![0]![0]).toBeGreaterThan(0.5)
    // #1, #2 and #4 come back on one row (mermaid: y=347 for all three).
    expect(s[1]![1]![0]).toBe(s[0]![1]![0])
    expect(s[3]![0]![0]).toBe(s[0]![1]![0])
    expect(s[5]![1]![0]).toBeGreaterThan(s[4]![1]![0])
  })

  it('Nine TD: nine strokes, nine arrowheads, no crossing', () => {
    const rows = fanRows(draw(sample('Nine Cluster Exit', 'TD')))
    expect(rows.at(-1)!.split('▼').length - 1).toBe(10)
    expect(rows.some((l) => l.includes('┼'))).toBe(false)
    expect(steps(sample('Nine Cluster Exit', 'TD'))).toHaveLength(9)
  })

  it('No Other Exit TD: the outer two step in by a column, the middle one is straight', () => {
    expect(fanRows(draw(sample('No Other Exit', 'TD')))).toEqual([
      '└───┬─┬─┬───┘',
      '    │ │ │',
      '    1 2 3',
      '    │ │ │',
      '    └┐│┌┘',
      '     │││',
      '     ▼▼▼',
    ])
  })

  it('wide labels: the ports are a label apart and the labels share a row', () => {
    const rows = fanRows(
      draw(`flowchart TD
  subgraph S [Cluster]
    a
  end
  S -->|yes| T
  S -->|maybe| T
  S -->|no| T
  S -->|other| U`),
    )
    expect(rows.some((l) => /yes +maybe +no/.test(l))).toBe(true)
    expect(rows.some((l) => l.includes('┼'))).toBe(false)
  })

  it('wide labels, one stepping towards its neighbour beside the cluster: the ports move apart', () => {
    const src = `flowchart TD
  subgraph S [Cluster]
    a
  end
  S -->|yes| T
  S -->|why| T
  S -->|not| T`
    // The real provider's hints, with only the first sibling stepping, to the right.
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        const [first, ...rest] = hints.edges.filter((e) => e.from === 'S')
        first!.steps = [{ at: 0.2, rows: 1 }]
        for (const e of rest) e.steps = []
        return hints
      },
    })
    try {
      const rows = fanRows(
        renderMermaidASCII(src, { colorMode: 'none' }).split('\n'),
      )
      // Four columns apart they read `yeswhy`.
      expect(rows).toContain('   yes why  not')
      expect(rows[1]).toBe('   └┐   │    │')
    } finally {
      registerAsciiLayout(undefined)
    }
  })

  it('a two-line label on another exit stays on its own drop; the fan is still drawn', () => {
    const lines = draw(`flowchart TD
  subgraph S [Cluster]
    a
  end
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|"one<br/>two"| U`)
    const rows = fanRows(lines).map((l) => l.trim())
    expect(rows.some((l) => /^1 2 3 +│$/.test(l))).toBe(true)
    expect(rows.some((l) => l.endsWith('one'))).toBe(true)
    expect(rows.some((l) => l.endsWith('two'))).toBe(true)
  })

  it('a two-line label keeps the fan the grid drew before', () => {
    const src = `flowchart TD
  subgraph S [Cluster]
    a
  end
  S -->|"one<br/>two"| T
  S -->|2| T
  S -->|3| T`
    const lines = draw(src)
    // The labels' shared row holds one line of text: three straight drops, as before.
    expect(lines.some((l) => l.includes('▼ ▼ ▼'))).toBe(true)
    expect(new Set(lines.map((l) => l.length)).size).toBe(1)
  })

  it('another exit to a node a layer further on keeps the former drawing', () => {
    // `U` lies below `T`, so its stroke cannot turn once on a row of the fan's gap.
    const lines = draw(`flowchart TD
  subgraph S [Cluster]
    a
  end
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S --> U
  T --> U`)
    // The former drawing: `U`'s stroke branches off the middle sibling's.
    expect(lines.some((l) => l.includes('│ ├─┼──┐'))).toBe(true)
  })

  it('a sibling ELK routes with three turns keeps the former drawing', () => {
    const src = sample('No Other Exit', 'TD')
    // The real provider's hints, with the first sibling's route given three turns.
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        const first = hints.edges.find((e) => e.from === 'S')!
        first.steps = [
          { at: 0.2, rows: 1 },
          { at: 0.5, rows: -1 },
          { at: 0.8, rows: 1 },
        ]
        return hints
      },
    })
    try {
      const lines = renderMermaidASCII(src, { colorMode: 'none' }).split('\n')
      // No sibling steps, the third included: three straight drops.
      expect(lines.some((l) => /[└┌][┐┘]/.test(l))).toBe(false)
      expect(lines.some((l) => l.includes('▼ ▼ ▼'))).toBe(true)
    } finally {
      registerAsciiLayout(undefined)
    }
  })

  it('without a provider the grid draws what it drew before', () => {
    const lines = draw(sample('Five Cluster Exit', 'TD'), false)
    expect(lines).toContain('  ┌────┬────┬────┬────┬──┘       │              ')
    expect(lines.some((l) => l.includes('▼ ▼ ▼ ▼ ▼'))).toBe(false)
  })
})

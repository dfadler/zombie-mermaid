/**
 * #3289: the middle sibling mermaid@12.3.0 bumps (`Six Cluster Exit Siblings`
 * LR/RL #4: down 17 px, along, back up, all inside the target's height) was
 * drawn as a run under the target's bottom border, ten rows from its exit.
 * `AsciiEdgeHint.steps` gives the bump's size and side, so its run now lies
 * that many rows from the exit, beside the target. #3310 case 2's fourth edge
 * (a 26 px dip in real, "shallow" in #3238) is the same shape, three rows.
 * Without a provider there are no hints and no fan.
 * (SVG draws the bump already; its snapshots are in ascii-cluster-fan-2886.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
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

const six = (dir: string): string =>
  samples
    .find((s) => s.title.includes('Six Cluster Exit'))!
    .source.replace(/^(\s*flowchart)\s+\w+/, `$1 ${dir}`)

const caseTwo = (dir: string): string => `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S -->|other| U`

const rowsOf = (src: string): string[] =>
  withHints(() => renderMermaidASCII(src, { colorMode: 'none' })).split('\n')

describe('a fan’s bumped middle sibling is drawn at mermaid’s size and side (#3289)', () => {
  it('Six LR: #4 dips two rows under its exit and comes back, beside T', () => {
    const rows = rowsOf(six('LR'))
    const run = rows.findIndex((r) => /└─+4─+┘/.test(r))
    expect(run).toBeGreaterThan(0)
    // The exit is two rows up, and its corner is the run's left end.
    expect(rows[run - 2]).toMatch(/├─+┐ +┌─+►│/)
    expect(rows[run - 2]!.indexOf('┐')).toBe(rows[run]!.indexOf('└'))
    // Beside T, not under it: T's box is still open on the run's row.
    expect(rows[run]).toMatch(/►│ +│ *$/)
    // The other under siblings still run below T.
    const bottom = rows.findIndex((r) => /│ +└─+┘ *$/.test(r))
    expect(rows.findIndex((r) => /─5─/.test(r))).toBeGreaterThan(bottom)
    expect(rows.findIndex((r) => /─6─/.test(r))).toBeGreaterThan(bottom)
  })

  for (const dir of ['LR', 'RL']) {
    it(`Six ${dir}: six ends on six cells, #4's first run before the middle as real's 0.37`, () => {
      const edges = withHints(() => readGrid(six(dir)).edges).filter(
        (e) => e.from === 'S' && e.to === 'T',
      )
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(6)
      expect(edges[3]!.runs).toHaveLength(2)
      expect(edges[3]!.runs![0]!.at).toBeLessThan(0.5)
      expect(edges[3]!.runs![0]!.len).toBe(2)
      expect(edges[3]!.runs![1]!.len).toBe(2)
    })

    it(`case 2 ${dir}: the fourth edge dips three rows, every label and head drawn`, () => {
      const text = rowsOf(caseTwo(dir)).join('\n')
      for (const label of ['first label', 'second', 'fourth', 'fifth one'])
        expect(text).toContain(label)
      expect(text.match(/[►◄]/g)).toHaveLength(6)
      const edges = withHints(() => readGrid(caseTwo(dir)).edges).filter(
        (e) => e.to === 'T',
      )
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(5)
      // Down three rows, then up two to its entry: the rise is the longer leg,
      // as mermaid's 26 px against 24 px (#3238). It was 3 and 4 before the fan's
      // exits moved with the third edge's stair (#3310).
      expect(edges[3]!.runs!.map((r) => r.len)).toEqual([3, 2])
      expect(edges[3]!.bend).toBeLessThan(0.5)
    })

    it(`Six ${dir} without a layout provider: no fan, six ends on six cells`, () => {
      const edges = readGrid(six(dir)).edges.filter((e) => e.to === 'T')
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(6)
    })
  }

  it('a bump up the canvas goes over: the steps’ sign picks the side', () => {
    // Six's steps with their signs flipped (the target above the exit's row).
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        for (const e of hints.edges)
          if (e.steps?.length === 2 && Math.abs(e.steps[0]!.rows) === 2)
            e.steps = e.steps.map((s) => ({ ...s, rows: -s.rows }))
        return hints
      },
    })
    let rows: string[]
    try {
      rows = renderMermaidASCII(six('LR'), { colorMode: 'none' }).split('\n')
    } finally {
      registerAsciiLayout(undefined)
    }
    const run = rows.findIndex((r) => /┌─+4─+┐/.test(r))
    expect(run).toBeGreaterThan(0)
    expect(rows[run + 2]).toMatch(/├─+┘ +└─+►│/)
  })

  it('a provider that gives no steps keeps the run under the target', () => {
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        for (const e of hints.edges) delete e.steps
        return hints
      },
    })
    let rows: string[]
    try {
      rows = renderMermaidASCII(six('LR'), { colorMode: 'none' }).split('\n')
    } finally {
      registerAsciiLayout(undefined)
    }
    const bottom = rows.findIndex((r) => /│ +└─+┘ *$/.test(r))
    expect(rows.findIndex((r) => /└─+4─+┘/.test(r))).toBeGreaterThan(bottom)
  })
})

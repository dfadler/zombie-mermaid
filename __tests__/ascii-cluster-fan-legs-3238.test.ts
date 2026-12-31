/**
 * #3238: the cluster with five labelled edges to `T` and `S -->|other| U`, left
 * to right. mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`), runs as length at
 * position along the gap: first label 41 px at 0.08 and 73 px at 0.92; second
 * 11 at 0.16 and 33 at 0.84; the third 7 at 0.32 and 5 at 0.76; fourth 26 at
 * 0.24 and 24 at 0.84; fifth one 56 at 0.16 and 64 at 0.92; other 87 at 0.08.
 *
 * Two things were drawn off those though the grid has the cells for them: the
 * third edge's first step stood beside the cluster's wall (0.11), and the fifth
 * edge's two legs were equal (9 and 9). The steps now take the columns nearest
 * mermaid's places, and the fifth edge's exit lies a row nearer its run, so its
 * second leg is the longer (8 and 9). `Five Cluster Exit Siblings` edge 3, one
 * 6 px step at 0.70, is drawn at 0.68: the next column (0.73) would touch the
 * second sibling's drop. Without a provider there are no hints and no fan. The
 * SVG and ASCII snapshots are in ascii-cluster-fan-2886.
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

const fan = (dir: string, edges: string): string =>
  `flowchart ${dir}\n  subgraph S [Cluster]\n    a\n  end\n${edges}`

const SIBLINGS = `  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T`

const five = (dir: string): string =>
  samples
    .find((s) => s.title.includes('Five Cluster Exit'))!
    .source.replace(/^(\s*flowchart)\s+\w+/, `$1 ${dir}`)

const toT = (src: string) =>
  withHints(() => readGrid(src).edges)
    .filter((e) => e.to === 'T')
    .map((e) => e.runs!)

describe('cluster-exit fan legs and steps where mermaid has them (#3238)', () => {
  for (const dir of ['LR', 'RL'] as const) {
    const src = fan(dir, `${SIBLINGS}\n  S -->|other| U`)

    it(`${dir}: the third edge's two steps lie at mermaid's places`, () => {
      const third = toT(src)[2]!
      expect(third.map((r) => r.len)).toEqual([1, 1])
      // Real: 0.32 and 0.76. Before: 0.11 and 0.71.
      expect(Math.abs(third[0]!.at - 0.32)).toBeLessThan(0.03)
      expect(Math.abs(third[1]!.at - 0.76)).toBeLessThan(0.03)
    })

    it(`${dir}: the fifth edge's second leg is the longer, the fourth's first`, () => {
      const [, , , fourth, fifth] = toT(src)
      // Real: 56 px then 64 px. Before: 9 and 9.
      expect(fifth!.map((r) => r.len)).toEqual([8, 9])
      // Real: 26 px then 24 px.
      expect(fourth!.map((r) => r.len)).toEqual([3, 2])
    })

    it(`${dir}: the first two siblings and the other exit are as they were`, () => {
      const [first, second] = toT(src)
      expect(first!.map((r) => r.len)).toEqual([3, 7])
      expect(second!.map((r) => r.len)).toEqual([3, 6])
      const text = withHints(() =>
        renderMermaidASCII(src, { colorMode: 'none' }),
      )
      expect(text).not.toMatch(/[┼+]/)
      expect(text.match(/[►◄]/g)).toHaveLength(6)
    })

    it(`${dir}: with the other exit first the stair steps the other way and the first edge's second leg is the longer`, () => {
      // The fan mirrored top to bottom. Real: first label 56 px then 63 px, the
      // third's steps at 0.32 and 0.76. Before: 9 and 9, and 0.11.
      const [first] = toT(fan(dir, `  S -->|other| U\n${SIBLINGS}`))
      const runs = toT(fan(dir, `  S -->|other| U\n${SIBLINGS}`))
      expect(first!.map((r) => r.len)).toEqual([8, 9])
      expect(Math.abs(runs[2]![0]!.at - 0.32)).toBeLessThan(0.03)
    })

    it(`Five ${dir}: the middle sibling's step is a cell clear of the nearest drop, no further`, () => {
      const third = toT(five(dir))[2]!
      // Real: one 6 px step at 0.70. Before: 0.64.
      expect(third).toHaveLength(1)
      expect(Math.abs(third[0]!.at - 0.7)).toBeLessThan(0.03)
      const lines = withHints(() =>
        renderMermaidASCII(five(dir), { colorMode: 'none' }),
      ).split('\n')
      // The step's corner, one blank, then the second sibling's drop.
      const row = lines.find((l) => /─3─/.test(l))!
      expect(row).toMatch(dir === 'LR' ? /┐ └─/ : /─┘ ┌/)
    })

    it(`${dir}: without a provider the drawing has every label`, () => {
      const bare = renderMermaidASCII(src, { colorMode: 'none' })
      for (const label of ['first label', 'second', 'fourth', 'fifth one'])
        expect(bare).toContain(label)
    })
  }
})

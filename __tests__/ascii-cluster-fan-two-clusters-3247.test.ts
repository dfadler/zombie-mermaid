/**
 * #3247: two clusters, each with three edges to one target that lies between
 * them, a row or more off each cluster's.
 *
 * mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`) draws none of them round the
 * target. Each is a Z, or a stair that ends as one, and the sibling that leaves
 * farthest from the target turns nearest it, so the routes nest. Longest run of
 * each, for the cluster above (`S2`): `x` 117 px at 0.84, `y` 76 px at 0.69, `z`
 * 29 px at 0.16; the cluster below (`S1`) mirrors it (`r`, `q`, `p`). The two
 * clusters' drops share their columns: one comes from above, one from below.
 *
 * The grid planned each cluster as a fan round the target, on tracks inserted
 * at the target once per cluster, so the inner sibling of each crossed the
 * other cluster's runs. Without a provider there are no hints and no fan. The
 * SVG and ASCII snapshots are in ascii-cluster-fan-2886.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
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

const two = (dir: string, last = 'S2 -->|z| T'): string => `flowchart ${dir}
  subgraph S1 [One]
    a
  end
  subgraph S2 [Two]
    b
  end
  S1 -->|p| T
  S1 -->|q| T
  S1 -->|r| T
  S2 -->|x| T
  S2 -->|y| T
  ${last}`

describe('two clusters fanning into one target between them (#3247)', () => {
  for (const dir of ['LR', 'RL'] as const) {
    const src = two(dir)
    const text = () =>
      withHints(() => renderMermaidASCII(src, { colorMode: 'none' }))
    const bends = () =>
      withHints(() => readGrid(src).edges).map((e) => [e.runs!.length, e.bend!])

    it(`${dir}: every sibling is one Z, turning where mermaid's longest run lies`, () => {
      const [p, q, r, x, y, z] = bends()
      for (const b of [p, q, r, x, y, z]) expect(b![0]).toBe(1)
      // Real: 0.84 for the outermost of each cluster, 0.69 for the next.
      for (const b of [r, x]) expect(b![1]).toBeGreaterThan(0.75)
      for (const b of [q, y]) {
        expect(b![1]).toBeGreaterThan(0.55)
        expect(b![1]).toBeLessThan(r![1]!)
      }
      // Real: 0.16 (the first step of a stair), beside the cluster.
      for (const b of [p, z]) expect(b![1]).toBeLessThan(0.25)
    })

    it(`${dir}: nothing crosses, every exit and entry has its own row`, () => {
      const lines = text().split('\n')
      expect(lines.join('')).not.toMatch(/[┼+]/)
      const [wall, head] = dir === 'LR' ? ['├', '►'] : ['┤', '◄']
      expect(lines.filter((l) => l.includes(wall))).toHaveLength(6)
      expect(lines.filter((l) => l.includes(head))).toHaveLength(6)
    })

    it(`${dir}: the entries keep the clusters' order, top to bottom`, () => {
      const lines = text().split('\n')
      const row = (label: string): number =>
        lines.findIndex((l) => new RegExp(`─${label}─`).test(l))
      // `z` and `p` are labelled on their run into the target: the upper cluster's above.
      expect(row('z')).toBeLessThan(row('p'))
      // The outer siblings are labelled on their run out of the cluster.
      expect(row('x')).toBeLessThan(row('y'))
      expect(row('q')).toBeLessThan(row('r'))
    })

    it(`${dir}: a target half a slot off its cluster nests the same way`, () => {
      // With `S2 --> T` unlabelled the target lies half a slot below `S2`'s row
      // (real: x 110 px at 0.84, y 69 px at 0.69, the third 16 px at 0.16 and 31 at 0.53).
      const half = two(dir, 'S2 --> T')
      const edges = withHints(() => readGrid(half).edges)
      for (const e of edges) expect(e.runs).toHaveLength(1)
      expect(edges.map((e) => e.bend! > 0.55)).toEqual([
        false,
        true,
        true,
        true,
        true,
        false,
      ])
      expect(
        withHints(() => renderMermaidASCII(half, { colorMode: 'none' })),
      ).not.toMatch(/[┼+]/)
    })

    it(`${dir}: without a provider the drawing has every label`, () => {
      const bare = renderMermaidASCII(src, { colorMode: 'none' })
      for (const label of ['p', 'q', 'r', 'x', 'y', 'z'])
        expect(bare).toContain(label)
    })
  }
})

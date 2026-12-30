/**
 * #3310 case 1: a cluster-exit fan with another, unlabelled exit to a node in the
 * layer between the cluster and the fan's target.
 *
 * mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`) centres `T` on the fan's exits
 * (its middle lies 4 px from the siblings' ports' middle) and rises beside the
 * cluster, before `U`. Each sibling's runs as length at position along the gap:
 * first label 57 px at 0.06 and 73 px at 0.94, second 27 at 0.13 and 33 at 0.87,
 * the third 9 at 0.19 and 5 at 0.81, fourth 9 at 0.19 and 24 at 0.87, fifth one
 * 40 at 0.13 and 64 at 0.94; `S --> U` 101 px at 0.25.
 *
 * The grid put `T` half a slot above the stand-in (whose centre lies below the
 * frame's by the title's room), so the fan's tracks cut through the stand-in:
 * every exit left one row and the first two siblings' rise was their longer leg.
 * Without a provider there are no hints and no fan.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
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

const fan = (dir: string): string => `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S --> U`

describe('a cluster-exit fan whose target mermaid centres on its exits (#3310 case 1)', () => {
  for (const dir of ['LR', 'RL'] as const) {
    const src = fan(dir)
    const runs = () =>
      withHints(() => readGrid(src).edges)
        .filter((e) => e.to === 'T')
        .map((e) => e.runs!)

    it(`${dir}: snapshots SVG and ASCII, with and without a provider`, () => {
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(
        withHints(() => renderMermaidASCII(src, { colorMode: 'none' })),
      ).toMatchSnapshot('ascii-hints')
      expect(renderMermaidASCII(src, { colorMode: 'none' })).toMatchSnapshot(
        'ascii-bare',
      )
    })

    it(`${dir}: the target shares the stand-in's row, so every exit has its own port`, () => {
      const text = withHints(() =>
        renderMermaidASCII(src, { colorMode: 'none' }),
      )
      const wall = dir === 'LR' ? '├' : '┤'
      // Five siblings and `S --> U`, each from a row of its own.
      expect(text.split('\n').filter((l) => l.includes(wall))).toHaveLength(6)
      const spots = withHints(() => readGrid(src).spots)
      expect(spots.T!.cross).toBe(spots.a!.cross)
    })

    it(`${dir}: the outer siblings' leg beside the target is the longer one, as mermaid's`, () => {
      const [first, second, , fourth, fifth] = runs()
      for (const r of [first!, second!, fourth!, fifth!]) {
        expect(r).toHaveLength(2)
        expect(r[1]!.len).toBeGreaterThan(r[0]!.len)
        // The rise beside the cluster (real 0.06 to 0.19), the drop beside the target (0.87, 0.94).
        expect(r[0]!.at).toBeLessThan(0.25)
        expect(r[1]!.at).toBeGreaterThan(0.8)
      }
    })

    it(`${dir}: the middle sibling bumps a row out and a row back`, () => {
      // Real: 9 px up at 0.19, 5 px down at 0.81; the 4 px between them is under a row.
      const third = runs()[2]!
      expect(third.map((r) => r.len)).toEqual([1, 1])
      expect(third[0]!.at).toBeLessThan(0.25)
      expect(third[1]!.at).toBeGreaterThan(0.75)
    })
  }
})

/**
 * #3373: a top-to-bottom cluster-exit fan whose other exit goes to a node a
 * layer past the fan's target.
 *
 * mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`) gives every exit its own port
 * (x 64, 100, 136 for the siblings, 172 for `S --> U`), drops `S --> U` straight
 * past `T`'s right edge (164) and steps it 14 px into `U` at 0.90 of its gap.
 * The siblings step at 0.81, 0.19 and 0.81.
 *
 * The grid gave up on the whole fan: `S --> U` branched off the second
 * sibling's stroke (bend 0.06) and the siblings were straight. It now leaves by
 * the wall cell past the member's box and drops beside `T`, which #3372 draws
 * clear of it. Without a provider there are no hints and no fan. The SVG and
 * ASCII snapshots are in ascii-cluster-fan-2886.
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

const fan = (dir: string): string => `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S --> U
  T --> U`

describe('another exit to a node a layer past the target has its own port (#3373)', () => {
  for (const dir of ['TD', 'BT'] as const) {
    const src = fan(dir)
    const lines = () =>
      withHints(() =>
        renderMermaidASCII(src, { colorMode: 'none' }).split('\n'),
      )
    const edges = () => withHints(() => readGrid(src).edges)

    it(`${dir}: four ports on the wall, nothing shared, nothing crossed`, () => {
      const text = lines()
      // The frame's flow-side wall carries every port.
      expect(
        Math.max(...text.map((l) => (l.match(/[┬┴]/g) ?? []).length)),
      ).toBe(4)
      expect(text.join('')).not.toMatch(/[┼├┤+]/)
    })

    it(`${dir}: the siblings step where mermaid steps them`, () => {
      const [first, second, third] = edges().filter((e) => e.to === 'T')
      // Real: 0.81, 0.19, 0.81.
      expect(first!.bend).toBeGreaterThan(0.5)
      expect(second!.bend).toBeLessThan(0.5)
      expect(third!.bend).toBeGreaterThan(0.5)
    })

    it(`${dir}: the exit drops beside the target and steps into its own, past the middle of its gap`, () => {
      const far = edges().find((e) => e.from === 'S' && e.to === 'U')!
      // Real: one 14 px step at 0.90.
      expect(far.runs).toHaveLength(1)
      expect(far.runs![0]!.len).toBeLessThanOrEqual(2)
      expect(far.bend).toBeGreaterThan(0.5)
      // A cell clear of the target's box on each of its rows.
      const row = lines().find((l) => /│ +T +│/.test(l))!
      expect(row).toMatch(/│ +T +│ +│/)
    })

    it(`${dir}: the two ends at the far node keep mermaid's order, the target's own exit first`, () => {
      const all = edges()
      const col = (from: string): number =>
        Number(
          all
            .find((e) => e.from === from && e.to === 'U')!
            .endCell!.split(',')[0],
        )
      // Real: `T --> U` enters at x 114, `S --> U` at 158.
      expect(col('T')).toBeLessThan(col('S'))
    })

    it(`${dir}: without a provider the drawing has every label and both far strokes`, () => {
      const bare = renderMermaidASCII(src, { colorMode: 'none' })
      for (const label of ['1', '2', '3', 'U', 'T'])
        expect(bare).toContain(label)
    })
  }

  it('two exits to nodes past the target keep the former drawing', () => {
    // Only the last exit on the wall has a wall cell past the member's box.
    const text = withHints(() =>
      renderMermaidASCII(
        fan('TD').replace('S --> U', 'S --> U\n  S --> V') + '\n  T --> V',
        { colorMode: 'none' },
      ),
    )
    for (const label of ['T', 'U', 'V']) expect(text).toContain(label)
    expect(text).toMatch(/[├┼┬]─/)
  })

  it('a target that is not drawn clear of the port keeps the former drawing', () => {
    // The real hints, with every sibling stepping a column right: the entries'
    // middle is the cluster's, the target is not offset, and its box would lie
    // against the exit's stroke.
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        for (const e of hints.edges.filter((h) => h.to === 'T'))
          e.steps = [{ at: 0.8, rows: 2 }]
        return hints
      },
    })
    try {
      const text = renderMermaidASCII(fan('TD'), { colorMode: 'none' })
      // The former drawing: `U`'s stroke branches off a sibling's.
      expect(text).toMatch(/[├┼]─/)
    } finally {
      registerAsciiLayout(undefined)
    }
  })
})

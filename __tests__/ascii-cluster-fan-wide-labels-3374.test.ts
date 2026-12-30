/**
 * #3374: a top-to-bottom cluster-exit fan with labels wider than its ports' pitch.
 *
 * mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`) keeps the ports 26 px apart
 * whatever the labels are, steps each stroke out to its label by a run of its own
 * size, and steps it back to entries 22 px apart; the labels share one row and
 * `a` and `T` keep their width. Runs as length at position along the gap: first
 * label 45 px at 0.11 and 78 px at 0.89, second 29 px at 0.78, the third 28 px at
 * 0.43, fourth 48 px at 0.33 and 26 px at 0.78, fifth one 96 px at 0.22 and 78 px
 * at 0.89.
 *
 * The grid stepped every sibling one column, so the ports were a label apart and
 * `a` and `T` were 63 columns wide. Each step is now a column per row of the
 * hint's `steps` (8 px). Without a provider there are no hints and no fan. The
 * SVG and ASCII snapshots are in ascii-cluster-fan-2886.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { stairMoves } from '../packages/ascii-renderer/src/cluster-fans.ts'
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

const WIDE = `  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S -->|other| U`

// Wide labels whose strokes mermaid barely steps: they cannot keep apart on narrow ports.
const NO_ROOM = `  S -->|first label| T
  S -->|second label| T
  S -->|third label| T`

// The other exit first: its target lies left of `T` and nothing lies right of it.
const OTHER_FIRST = `  S -->|other| U
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T`

const ALONE = WIDE.replace('\n  S -->|other| U', '')

const LABELS = ['first label', 'second', 'fourth', 'fifth one']

const runsToT = (src: string): number[][] =>
  withHints(() => readGrid(src).edges)
    .filter((e) => e.to === 'T')
    .map((e) => (e.runs ?? []).map((r) => r.len))

const labelRow = (src: string): string =>
  withHints(() => renderMermaidASCII(src, { colorMode: 'none' }))
    .split('\n')
    .find((l) => l.includes('first label'))!

describe('stairMoves, wide (#3374)', () => {
  it("keeps each step's own size, a column per row", () => {
    expect(
      stairMoves(
        [
          { at: 0.11, rows: -6 },
          { at: 0.89, rows: 10 },
        ],
        true,
      ),
    ).toEqual([
      { at: 0.11, dx: -6 },
      { at: 0.89, dx: 10 },
    ])
    // The one-column steps of #3233 are unchanged.
    expect(
      stairMoves([
        { at: 0.11, rows: -6 },
        { at: 0.89, rows: 10 },
      ]),
    ).toEqual([
      { at: 0.11, dx: -1 },
      { at: 0.89, dx: 2 },
    ])
  })
})

describe('a top-to-bottom fan with wide labels steps out to them (#3374)', () => {
  for (const dir of ['TD', 'BT'] as const) {
    const src = fan(dir, WIDE)
    const text = () =>
      withHints(() => renderMermaidASCII(src, { colorMode: 'none' }))

    it(`${dir}: each sibling's runs are mermaid's, a column per 8 px`, () => {
      const runs = withHints(() => readGrid(src).edges)
        .filter((e) => e.to === 'T')
        .map((e) => e.runs!.map((r) => r.len))
      // Real: 45 and 78 px, 29, 28, 48 and 26, 96 and 78.
      expect(runs).toEqual([[6, 10], [4], [3], [6, 3], [12, 10]])
    })

    it(`${dir}: the boxes keep their width and the labels share a row`, () => {
      const lines = text().split('\n')
      // 63 columns before: the ports were a label and a cell apart.
      const box = lines.find((l) => /│ +T +│/.test(l))!.match(/│ +T +│/)![0]
      expect(box.length).toBeLessThanOrEqual(25)
      const row = lines.find((l) => l.includes('first label'))!
      for (const label of LABELS) expect(row).toContain(label)
      // Labels on one row keep a cell between them.
      expect(row).not.toMatch(/first labelsecond|fourthfifth/)
      expect(lines.join('')).not.toMatch(/[┼+]/)
    })

    it(`${dir}: a label keeps two cells clear of the other exit's drop`, () => {
      // Real: the fifth stroke at x 291, the other exit's drop at 361.
      expect(labelRow(src)).toMatch(/fifth one {2,}other/)
    })

    it(`${dir}: the other exit on the left, and room on the canvas for the strokes on the right`, () => {
      const other = fan(dir, OTHER_FIRST)
      // Real: 100 and 78 px, 46 and 21, 28, 33, 38 and 75.
      expect(runsToT(other)).toEqual([[13, 10], [6, 3], [3], [4], [5, 9]])
      expect(labelRow(other)).toMatch(
        /other {2,}first label +second +│ +fourth +fifth one/,
      )
      // The fifth stroke steps out past `T`'s box and is drawn whole.
      const lines = withHints(() =>
        renderMermaidASCII(other, { colorMode: 'none' }),
      ).split('\n')
      // A clipped stroke ends its row on a run.
      expect(lines.some((l) => l.trimEnd().endsWith('─'))).toBe(false)
      expect(lines.join('')).not.toMatch(/[┼+]/)
    })

    it(`${dir}: no other exit: room on both sides, the unlabelled stroke a cell from the labels`, () => {
      const alone = fan(dir, ALONE)
      // Real: 64 and 79 px, 7, 2 (under a row: straight), 10, 57 and 75.
      expect(runsToT(alone)).toEqual([[8, 10], [1], [], [1], [7, 9]])
      expect(labelRow(alone)).toMatch(
        /^ +first label +second +│ +fourth +fifth one/,
      )
    })

    it(`${dir}: labels that cannot keep apart on narrow ports spread the ports, as before`, () => {
      const lines = withHints(() =>
        renderMermaidASCII(fan(dir, NO_ROOM), { colorMode: 'none' }),
      ).split('\n')
      const row = lines.find((l) => l.includes('first label'))!
      expect(row).toMatch(/first label +second label +third label/)
    })

    it(`${dir}: steps that would run one stroke through another spread the ports, as before`, () => {
      // The real hints, with the unlabelled third sibling stepping 30 columns across
      // the fourth and fifth (the labels still keep apart).
      registerAsciiLayout({
        graph: (g) => {
          const hints = asciiLayoutProvider.graph!(g)!
          hints.edges.filter((e) => e.to === 'T')[2]!.steps = [
            { at: 0.2, rows: 30 },
          ]
          return hints
        },
      })
      try {
        const lines = renderMermaidASCII(src, { colorMode: 'none' }).split('\n')
        expect(lines.join('')).not.toMatch(/[┼+]/)
        // One-column steps on ports a label apart: the wide boxes of before.
        const box = lines.find((l) => /│ +T +│/.test(l))!.match(/│ +T +│/)![0]
        expect(box.length).toBeGreaterThan(40)
        // Still a fan from six ports, the labels on one row (not the staircase).
        const row = lines.find((l) => l.includes('first label'))!
        for (const label of LABELS) expect(row).toContain(label)
      } finally {
        registerAsciiLayout(undefined)
      }
    })

    it(`${dir}: without a provider the drawing has every label`, () => {
      const bare = renderMermaidASCII(src, { colorMode: 'none' })
      for (const label of [...LABELS, 'other']) expect(bare).toContain(label)
    })
  }
})

/**
 * #3345: with a layout provider, in LR and RL, the labels of the edges out of a
 * decision were drawn beside a turn (`38`, `Fp`: next to their vertical, on no
 * stroke; `VW` on its vertical; `Zq` on the row above its last run).
 *
 * mermaid@12.3.0 has each label on a horizontal run of its own edge, between
 * the edge's two turns (LR sample: turns at x 206 and 269, all four labels at
 * x 233: `VW` y 27, `38` y 72, `Fp` y 117, `Zq` y 162). The grid draws one turn
 * per edge, at ELK's bend: `38` and `Fp` turn beside their target, so their
 * label is on the run out of the decision (mermaid's first step, 8 px and 7 px,
 * is under half a text row); `VW` and `Zq` turn beside the decision, so theirs
 * is on the run into the target.
 *
 * Not into a decision: the edges still end on one port cell there, so the old
 * placement stays. Without a provider the grid's own layout is unchanged. The
 * SVG snapshots only pin that renderer's output for the same sources: it draws
 * ELK's own routes and label positions, and this change leaves it alone.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (source: string, hints: boolean): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source, { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

/** The four labels, `n` characters each. */
const lanes = (dir: string, n = 2): string => {
  const [vw, t8, fp, zq] = ['VW', '38', 'Fp', 'Zq'].map((l) =>
    l.repeat(n).slice(0, n),
  )
  return `flowchart ${dir}
  n1["F1"]
  n2["l2"]
  n3{"3D"}
  n3 -.->|${vw}| n2
  n3 ---|${t8}| n2
  n3 -->|${fp}| n1
  n3 ==>|${zq}| n1
`
}

/** The same four edges, into the decision. */
const into = (dir: string): string => `flowchart ${dir}
  n1["F1"]
  n2["l2"]
  n3{"3D"}
  n2 -.->|VW| n3
  n2 ---|38| n3
  n1 -->|Fp| n3
  n1 ==>|Zq| n3
`

/** `B --> C` is straight in ELK (no turn to hint); the grid draws it as a Z. */
const pipeline = `flowchart LR
  subgraph ci [CI Pipeline]
    A[Push Code] --> B{Tests Pass?}
    B -->|Yes| C[Build Image]
    B -->|No| D[Fix & Retry]
    D -.-> A
  end
  C --> E([Deploy Staging])
  E --> F{QA Approved?}
  F -->|Yes| G((Production))
  F -->|No| D
`

/** The cell before and the cell after `text` in its row. */
const beside = (out: string, text: string): string => {
  const row = out.split('\n').find((r) => r.includes(text))!
  const x = row.indexOf(text)
  return (row[x - 1] ?? ' ') + (row[x + text.length] ?? ' ')
}

describe('with a layout provider, a decision’s labels sit on a run of their own edge (#3345)', () => {
  it('LR: `38` and `Fp` on the run out of the decision, `VW` and `Zq` on the run into the target', () => {
    const out = render(lanes('LR'), true)
    // A stroke cell of the edge's own style on both sides of each label.
    expect(beside(out, 'VW')).toBe('┄┄')
    expect(beside(out, '38')).toBe('──')
    expect(beside(out, 'Fp')).toBe('──')
    expect(beside(out, 'Zq')).toBe('━━')
    expect(out).toMatch(/┌┄+VW┄+►│ {4}│/)
    expect(out).toMatch(/╲─+38─+┘/)
    expect(out).toMatch(/╱─+Fp─+┐/)
    expect(out).toMatch(/└━+Zq━+►│ {4}│/)
    // The slants are whole: two glyphs on each of the diamond's eight slant rows.
    expect(out.match(/[╱╲]/g)).toHaveLength(16)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(lanes('LR'))).toMatchSnapshot('svg')
  })

  it('RL: the same, mirrored', () => {
    const out = render(lanes('RL'), true)
    expect(out).toMatch(/│ {4}│◄┄+VW┄+┐/)
    expect(out).toMatch(/└─+38─+╱/)
    expect(out).toMatch(/┌─+Fp─+╲/)
    expect(out).toMatch(/│ {4}│◄━+Zq━+┘/)
    expect(out.match(/[╱╲]/g)).toHaveLength(16)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(lanes('RL'))).toMatchSnapshot('svg')
  })

  it('LR, five-character labels: the gap widens so the run into the target keeps a stroke each side', () => {
    const out = render(lanes('LR', 5), true)
    expect(out).toMatch(/┌┄+VWVWV┄+►│/)
    expect(out).toMatch(/└━+ZqZqZ━+►│/)
    // A stroke cell between the label and the corner too, not `38383┘`.
    expect(out).toMatch(/╲─+38383─+┘/)
    expect(out).toMatch(/╱─+FpFpF─+┐/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(lanes('LR', 5))).toMatchSnapshot('svg')
  })

  it('LR, a route ELK draws straight: the label is on the run out of the decision', () => {
    // mermaid@12.3.0: `Yes` at x 443 over `[397,125] [422,125] [565,125]`, a
    // quarter of the way along, beside the decision; `No` at (443, 174) on
    // `[397,175] [422,175] [452,175] [452,197] ...`, before its first turn.
    const out = render(pipeline, true)
    expect(out).toMatch(/╲─+Yes─+┘/)
    expect(out).toMatch(/╱─+No─+┐/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(pipeline)).toMatchSnapshot('svg')
  })

  it('LR into a decision: the placement is unchanged, each label drawn once', () => {
    const out = render(into('LR'), true)
    // `VW` and `Zq` end on one port cell: their labels stay off that shared run.
    expect(beside(out, 'VW')).toBe('  ')
    expect(beside(out, 'Zq')).toBe('  ')
    for (const l of ['VW', '38', 'Fp', 'Zq']) {
      expect(out.split(l)).toHaveLength(2)
    }
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(into('LR'))).toMatchSnapshot('svg')
  })

  it('TD: unchanged, each label on its drop', () => {
    const out = render(lanes('TD'), true)
    expect(out).toMatch(/^VW 38 {7}Fp Zq *$/m)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(lanes('TD'))).toMatchSnapshot('svg')
  })
})

describe('without a provider the grid’s own layout is unchanged (#3345)', () => {
  for (const dir of ['LR', 'RL']) {
    it(`${dir}: \`38\` and \`Zq\` on their runs, \`VW\` and \`Fp\` on their verticals`, () => {
      const out = render(lanes(dir), false)
      expect(beside(out, '38')).toBe('──')
      expect(beside(out, 'Zq')).toBe('━━')
      // On a vertical: the stroke carries on in the rows above and below.
      const rows = out.split('\n')
      for (const [label, stroke] of [
        ['VW', '┆'],
        ['Fp', '│'],
      ] as const) {
        const y = rows.findIndex((r) => r.includes(label))
        const x = rows[y]!.indexOf(label)
        const cells = (r: string): string => r.slice(x, x + 2)
        expect(cells(rows[y - 1]!)).toContain(stroke)
        expect(cells(rows[y + 1]!)).toContain(stroke)
      }
      expect(out).toMatchSnapshot('ascii')
    })
  }
})

/**
 * `layoutEdgeLabelFontSize` boxes edge labels the way mermaid@12.3.0 does
 * (16px) without changing the drawn text, and with it the 70px edge spacing
 * that stood in for those boxes is not needed. Numbers are from mermaid@12.3.0
 * (headless, `scripts/lib/oracle-layout.ts`) on `Five Cluster Exit Siblings`:
 * T sits 196px below `a` (TD), 25px left of Start, and U 192px right of T.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { setTrebuchetMetrics } from '@zombie-mermaid/core'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { layoutFlowchartSync } from '@zombie-mermaid/svg-renderer'
import { buildElkEdgeLabel } from '../layout-engine/elk-graph-builder.ts'

const SRC = `flowchart TD
  subgraph S [Cluster]
    a
  end
  Start --> S
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|4| T
  S -->|5| T
  S -->|other| U`

const centre = (n: {
  x: number
  y: number
  width: number
  height: number
}) => ({
  x: n.x + n.width / 2,
  y: n.y + n.height / 2,
})

function gaps(options: { layoutEdgeLabelFontSize?: number }) {
  const p = layoutFlowchartSync(parseMermaid(SRC), {
    fontSizes: { nodeLabel: 16 },
    ...options,
  })
  const at = (id: string) => centre(p.nodes.find((n) => n.id === id)!)
  return {
    down: at('T').y - at('a').y,
    startToT: at('T').x - at('Start').x,
    tToU: at('U').x - at('T').x,
  }
}

describe('layoutEdgeLabelFontSize', () => {
  it('lays Five Cluster Exit Siblings out within a few px of mermaid@12.3.0', () => {
    const g = gaps({ layoutEdgeLabelFontSize: 16 })
    expect(Math.abs(g.down - 196)).toBeLessThan(6)
    expect(Math.abs(g.startToT - -25)).toBeLessThan(6)
    expect(Math.abs(g.tToU - 192)).toBeLessThan(6)
  })

  it('leaves the default layout alone', () => {
    const g = gaps({})
    expect(g.tToU).toBeGreaterThan(250)
  })
})

/**
 * `mermaidLabelBoxes` (set by the SVG renderer for flowcharts with subgraphs, #3235):
 * a label is boxed at its text width by a 24px line and parallel edges sit 20px
 * apart, as mermaid@12.3.0 does. Real, LR `Five Cluster Exit Siblings`: Start y
 * 121, T y 120 (T 1px above Start), U y 250 (130px below T); TD `Nine`: T 336px below `a`.
 */
describe('mermaidLabelBoxes', () => {
  // The renderer measures with mermaid's own font stack (Trebuchet).
  beforeAll(() => setTrebuchetMetrics(true))
  afterAll(() => setTrebuchetMetrics(false))

  const sample = (src: string) => {
    const p = layoutFlowchartSync(parseMermaid(src), {
      fontSizes: { nodeLabel: 16 },
      layoutEdgeLabelFontSize: 16,
      mermaidLabelBoxes: true,
    })
    return (id: string) => centre(p.nodes.find((n) => n.id === id)!)
  }

  it('puts T level with Start in LR, with U below it, as mermaid@12.3.0 does', () => {
    const at = sample(SRC.replace('flowchart TD', 'flowchart LR'))
    expect(Math.abs(at('T').y - at('Start').y - -1)).toBeLessThan(6)
    expect(Math.abs(at('U').y - at('T').y - 130)).toBeLessThan(15)
  })

  it('puts T 336px below a for nine siblings in TD', () => {
    const nine = SRC.replace(
      /  S -->\|1\| T[\s\S]*\|5\| T/,
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `  S -->|${i}| T`).join('\n'),
    )
    const at = sample(nine)
    expect(Math.abs(at('T').y - at('a').y - 336)).toBeLessThan(6)
  })

  it('puts T 256px below a for six siblings in TD (real 256; 196 without the ports spacing)', () => {
    const six = SRC.replace(
      /  S -->\|1\| T[\s\S]*\|5\| T/,
      [1, 2, 3, 4, 5, 6].map((i) => `  S -->|${i}| T`).join('\n'),
    )
    const at = sample(six)
    expect(Math.abs(at('T').y - at('a').y - 256)).toBeLessThan(6)
  })

  it('spreads nine entries over 22px of T, as mermaid@12.3.0 does (real 197 to 219)', () => {
    const nine = SRC.replace(
      /  S -->\|1\| T[\s\S]*\|5\| T/,
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `  S -->|${i}| T`).join('\n'),
    ).replace('flowchart TD', 'flowchart LR')
    const p = layoutFlowchartSync(parseMermaid(nine), {
      fontSizes: { nodeLabel: 16 },
      layoutEdgeLabelFontSize: 16,
      mermaidLabelBoxes: true,
    })
    const ys = p.edges
      .filter((e) => e.target === 'T')
      .map((e) => e.points[e.points.length - 1]!.y)
    expect(ys).toHaveLength(9)
    expect(Math.abs(Math.max(...ys) - Math.min(...ys) - 22)).toBeLessThan(4)
  })

  it('boxes a label at its text width by a 24px line, without the +8 padding', () => {
    const padded = buildElkEdgeLabel('Yes', { fontSize: 16 })
    const exact = buildElkEdgeLabel('Yes', {
      fontSize: 16,
      lineHeight: 24,
      exactWidth: true,
    })
    expect(exact.height).toBe(24)
    expect((padded.width ?? 0) - (exact.width ?? 0)).toBe(8)
  })
})

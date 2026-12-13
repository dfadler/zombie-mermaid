/**
 * A flowchart without a subgraph is laid out the way mermaid@12.3.0 lays it out:
 * 16px label boxes, `portsSurrounding` and its parallel-edge spacing (Dense Duplicate
 * Edges b->c bent at 0.50, real bends it at 0.40), a node thinner than 24px put on the
 * edge that reaches it, and 39px parallelograms/trapezoids.
 */
// Provenance: every number below was read from mermaid@12.3.0 rendered headless
// (`scripts/lib/oracle-layout.ts`); the SVG offset from the oracle is the canvas padding.
import { describe, it, expect } from 'vitest'
import { setTrebuchetMetrics } from '@zombie-mermaid/core'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { layoutFlowchartSync, renderMermaidSVG } from '../index.ts'

const centre = (n: {
  x: number
  y: number
  width: number
  height: number
}) => ({
  x: n.x + n.width / 2,
  y: n.y + n.height / 2,
})

describe('flowchart layout without a subgraph', () => {
  it('bends Dense Duplicate Edges b->c where mermaid@12.3.0 does (0.40 and 0.20)', () => {
    const svg = renderMermaidSVG(
      'flowchart TD\n  a\n  b\n  c\n  a --> b\n  a --> b\n  a --> b\n  a --> b\n  b --> c\n  b --> c\n  a --> c\n  a --> c\n  c --> a\n  c --> a',
    )
    const paths = [
      ...svg.matchAll(
        /<path class="edge" data-from="b" data-to="c"[^>]* d="([^"]*)"/g,
      ),
    ].map((m) => m[1])
    // Real: [66,208] [66,248] [136.64,248] [136.64,308] and [110,208] [110,228] [155.5,228] [155.5,308].
    expect(paths).toEqual([
      'M 94 236 L 94 268.93 Q 94 276, 101.07 276 L 157.57 276 Q 164.64 276, 164.64 283.07 L 164.64 336',
      'M 138 236 L 138 248.93 Q 138 256, 145.07 256 L 176.43 256 Q 183.5 256, 183.5 263.07 L 183.5 336',
    ])
  })

  it('puts a small circle on the centre line of the node whose edge reaches it', () => {
    setTrebuchetMetrics(true)
    const opts = { fontSizes: { nodeLabel: 16 } } as const
    for (const dir of ['TD', 'LR'] as const) {
      const g = layoutFlowchartSync(
        parseMermaid(
          `flowchart ${dir}\n  A@{ shape: cloud, label: "cloud" }\n  D@{ shape: sm-circ }\n  A --> D`,
        ),
        { ...opts, layoutEdgeLabelFontSize: 16, mermaidLabelBoxes: true },
      )
      const [a, d] = [g.nodes[0]!, g.nodes[1]!]
      const [ca, cd] = [centre(a), centre(d)]
      // ELK keeps a 14px node a margin off the port; real slides it back onto the edge.
      if (dir === 'TD') expect(cd.x).toBeCloseTo(ca.x, 6)
      else expect(cd.y).toBeCloseTo(ca.y, 6)
    }
  })

  it('leaves a node a full 24px along its face where ELK put it', () => {
    const g = layoutFlowchartSync(
      parseMermaid(
        'flowchart TD\n  A@{ shape: cloud, label: "cloud" }\n  E@{ shape: fork }\n  A --> E',
      ),
      {
        fontSizes: { nodeLabel: 16 },
        layoutEdgeLabelFontSize: 16,
        mermaidLabelBoxes: true,
      },
    )
    expect(centre(g.nodes[1]!).x).toBeCloseTo(centre(g.nodes[0]!).x, 6)
    expect(g.nodes[1]!.width).toBe(70)
  })

  it('sizes parallelograms and trapezoids as mermaid@12.3.0 does', () => {
    const g = layoutFlowchartSync(
      parseMermaid(
        'flowchart LR\n  A[/Read Input/] --> B[\\Write Output\\] --> C[/Trap\\] --> D[\\Trap2/] --> E[Rect]',
      ),
      { fontSizes: { nodeLabel: 16 } },
    )
    // Real: 189x39, 189x39, 189x39, 234x54, 152x48.
    expect(g.nodes.map((n) => [Math.round(n.width), n.height])).toEqual([
      [189, 39],
      [189, 39],
      [189, 39],
      [234, 54],
      [152, 48],
    ])
  })
})

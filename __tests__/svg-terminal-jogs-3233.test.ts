/**
 * #3233: the SVG layout straightens the jog ELK leaves at an edge's end, as
 * mermaid@12.3.0 does (`straightenEdgeTerminals`), so cluster-exit siblings
 * share its bend rows. The ASCII bend hints read that route too; the grid does
 * not draw every one of them yet, so the ASCII output is unchanged.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { setTrebuchetMetrics } from '@zombie-mermaid/core'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const FIVE = (dir: string): string => `flowchart ${dir}
  Start --> S
  subgraph S[Cluster]
    a
  end
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|4| T
  S -->|5| T
  S -->|other| U`

/** A jog 16px wide, 20px from a decision's slant: mermaid@12.3.0 keeps it. */
const DIAMOND = `flowchart TD
  subgraph 前端
    A[用户] -->|请求| B[ログイン]
  end
  B -->|확인| C{결정}
  C -->|はい| D[完了]
  C -->|いいえ| A`

const LANES = `flowchart LR
  n1["F1"]
  n2["l2"]
  n3{"3D"}
  n3 -.->|VW| n2
  n3 ---|38| n2
  n3 -->|Fp| n1
  n3 ==>|Zq| n1`

/** The corners of each edge drawn into `to`: its start, each rounded bend's corner, its end. */
const routes = (svg: string, to: string): number[][][] =>
  [
    ...svg.matchAll(
      /<path class="edge"[^>]*data-to="([^"]*)"[^>]* d="([^"]*)"/g,
    ),
  ]
    .filter((m) => m[1] === to)
    .map((m) => {
      const d = m[2]!
      const pair = (t: string): number[] => t.trim().split(/[ ,]+/).map(Number)
      return [
        pair(/^M ([-\d. ]+?) [LQ]/.exec(d)![1]!),
        ...[...d.matchAll(/Q ([-\d. ]+),/g)].map((q) => pair(q[1]!)),
        pair(/L ([-\d. ]+)$/.exec(d)![1]!),
      ]
    })

const draw = (src: string, hints: boolean): string => {
  registerAsciiLayout(hints ? asciiLayoutProvider : undefined)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

describe('SVG straightens the jog at an edge end (#3233)', () => {
  it.each(['TD', 'BT'])(
    '%s: siblings 1, 3 and 4 share one bend row, as mermaid@12.3.0 draws them',
    (dir) => {
      const toT = routes(renderMermaidSVG(FIVE(dir)), 'T')
      expect(toT).toHaveLength(5)
      // One sideways run each (four points), and three of them on one row.
      const rows = toT.map((p) => {
        expect(p).toHaveLength(4)
        expect(p[1]![1]).toBe(p[2]![1])
        return p[1]![1]
      })
      expect(rows[0]).toBe(rows[2])
      expect(rows[0]).toBe(rows[3])
      expect(new Set(rows).size).toBe(3)
    },
  )

  it('keeps a jog beside a decision’s slant', () => {
    // B -> C: down, a 2px step, down, a 16px step 20px above the slant, down.
    const [toC] = routes(renderMermaidSVG(DIAMOND), 'C')
    expect(toC).toHaveLength(6)
  })

  it('reads the ASCII bend hints from the straightened route, at mermaid’s label widths', () => {
    // Mermaid@12.3.0 bends the first and last of these at 0.44. ELK's own route
    // (or one laid out with Inter's label widths) reads 0.25.
    // As `renderMermaidASCII` leaves them: an earlier SVG render switches Trebuchet on.
    setTrebuchetMetrics(false)
    const hints = asciiLayoutProvider.graph!(parseMermaid(LANES))!
    expect(hints.edges[0]!.bend).toBeCloseTo(0.46, 2)
    expect(hints.edges[3]!.bend).toBeCloseTo(0.46, 2)
  })

  it.each([
    ['five-TD', FIVE('TD')],
    ['five-BT', FIVE('BT')],
    ['diamond', DIAMOND],
    ['lanes', LANES],
  ])('%s: snapshots SVG and ASCII (grid and ELK hints)', (name, src) => {
    expect(renderMermaidSVG(src)).toMatchSnapshot(`${name}-svg`)
    expect(draw(src, false)).toMatchSnapshot(`${name}-ascii-grid`)
    expect(draw(src, true)).toMatchSnapshot(`${name}-ascii-hints`)
  })
})

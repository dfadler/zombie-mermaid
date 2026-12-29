/**
 * #3233: mermaid@12.3.0 straightens the small jog ELK leaves at an edge's end
 * (`straightenEdgeTerminals` in its elk/render.ts), so the labelled siblings
 * that leave a cluster for one target share a bend row.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { setTrebuchetMetrics } from '@zombie-mermaid/core'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { layoutFlowchartSync } from '@zombie-mermaid/svg-renderer'
import {
  straightenTerminalJogs,
  type LabelBox,
} from '../layout-engine/jog-straightening.ts'

const pt = (x: number, y: number) => ({ x, y })
/** Port, 20 down, `jog` sideways, down to 100, over to x=40, down to 140. */
const route = (jog: number, run = 20) => [
  pt(0, 0),
  pt(0, run),
  pt(jog, run),
  pt(jog, 100),
  pt(40, 100),
  pt(40, 140),
]
const straighten = (
  routes: { x: number; y: number }[][],
  labels: (LabelBox | undefined)[] = routes.map(() => undefined),
) => {
  straightenTerminalJogs(routes, labels)
  return { routes, labels }
}

describe('straightenTerminalJogs', () => {
  it('runs straight out of the port to the next bend row', () => {
    expect(straighten([route(-10)]).routes[0]).toEqual([
      pt(0, 0),
      pt(0, 100),
      pt(40, 100),
      pt(40, 140),
    ])
  })

  it('straightens the jog at the target end too, and a horizontal one', () => {
    expect(straighten([route(-10).reverse()]).routes[0]).toEqual(
      [pt(0, 0), pt(0, 100), pt(40, 100), pt(40, 140)].reverse(),
    )
    const flipped = route(-10).map((p) => pt(p.y, p.x))
    expect(straighten([flipped]).routes[0]).toEqual([
      pt(0, 0),
      pt(100, 0),
      pt(100, 40),
      pt(140, 40),
    ])
  })

  it('keeps a jog over 16px, a first run over 30px, and a plain Z', () => {
    for (const r of [
      route(-17),
      route(-10, 31),
      [pt(0, 0), pt(0, 20), pt(8, 20), pt(8, 140)],
    ]) {
      expect(straighten([[...r]]).routes[0]).toEqual(r)
    }
    expect(straighten([route(-16)]).routes[0]).toHaveLength(4)
    expect(straighten([route(-10, 30)]).routes[0]).toHaveLength(4)
  })

  it('keeps a jog that turns back, one that runs on to the end, and a diagonal', () => {
    for (const r of [
      [pt(0, 20), pt(0, 0), pt(-10, 0), pt(-10, 100), pt(40, 100), pt(40, 140)],
      [pt(0, 0), pt(0, 20), pt(-10, 20), pt(-10, 100), pt(-10, 140)],
      [pt(0, 0), pt(3, 20), pt(-10, 20), pt(-10, 100), pt(40, 100)],
    ]) {
      expect(straighten([[...r]]).routes[0]).toEqual(r)
    }
  })

  it('keeps the jog when straightening it would add a crossing', () => {
    // A stroke across the port's line but short of the label's lane.
    const across = [pt(-4, 50), pt(4, 50)]
    expect(straighten([route(-10), across]).routes[0]).toEqual(route(-10))
    // One that crosses both lines costs nothing extra.
    const both = [pt(-20, 50), pt(4, 50)]
    expect(straighten([route(-10), both]).routes[0]).toHaveLength(4)
  })

  it('moves the label with its run, and keeps the jog when the line would cover a label', () => {
    const label: LabelBox = { centre: pt(-10, 60), width: 8, height: 24 }
    const moved = straighten([route(-10)], [label])
    expect(moved.routes[0]).toHaveLength(4)
    expect(moved.labels[0]).toEqual({ ...label, centre: pt(0, 60) })
    // Another edge's label sits on the port's line.
    const blocked = straighten(
      [route(-10), [pt(200, 0), pt(200, 140)]],
      [undefined, { centre: pt(0, 60), width: 8, height: 24 }],
    )
    expect(blocked.routes[0]).toEqual(route(-10))
    // This edge's label would land on another edge's line.
    const landed = straighten(
      [route(-10), [pt(2, 30), pt(2, 90)]],
      [label, undefined],
    )
    expect(landed.routes[0]).toEqual(route(-10))
    expect(landed.labels[0]).toBe(label)
  })

  it('projects the label onto the nearer run when both ends are straightened', () => {
    const both = [
      pt(0, 0),
      pt(0, 20),
      pt(-10, 20),
      pt(-10, 100),
      pt(60, 100),
      pt(60, 180),
      pt(50, 180),
      pt(50, 200),
    ]
    const label: LabelBox = { centre: pt(60, 140), width: 8, height: 24 }
    const out = straighten([both], [label])
    expect(out.routes[0]).toEqual([
      pt(0, 0),
      pt(0, 100),
      pt(50, 100),
      pt(50, 200),
    ])
    expect(out.labels[0]!.centre).toEqual(pt(50, 140))
  })

  it('projects onto the first run when that is the nearer one, and onto a run of no length', () => {
    const both = [
      pt(0, 0),
      pt(0, 20),
      pt(-10, 20),
      pt(-10, 100),
      pt(60, 100),
      pt(60, 180),
      pt(50, 180),
      pt(50, 200),
    ]
    const near: LabelBox = { centre: pt(-10, 60), width: 8, height: 24 }
    expect(straighten([both], [near]).labels[0]!.centre).toEqual(pt(0, 60))
    // The run after the jog goes down and comes back to where it began.
    const back = [
      pt(0, 0),
      pt(0, 20),
      pt(-10, 20),
      pt(-10, 100),
      pt(-10, 20),
      pt(40, 20),
      pt(40, 140),
    ]
    const label: LabelBox = { centre: pt(-10, 60), width: 8, height: 24 }
    expect(straighten([back], [label]).labels[0]!.centre).toEqual(pt(0, 20))
  })
})

const FIVE = `flowchart TD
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

/** Where each S->T edge's sideways run lies, as a fraction of its length. */
const bends = (source: string): string[] => {
  setTrebuchetMetrics(true)
  const g = layoutFlowchartSync(parseMermaid(source), {
    fontSizes: { nodeLabel: 16 },
    layoutEdgeLabelFontSize: 16,
    mermaidLabelBoxes: true,
  } as never)
  return g.edges
    .filter((e) => e.target === 'T')
    .map((e) => {
      const p = e.points
      const vertical = /TD|BT/.test(source)
      const m = (q: { x: number; y: number }) => (vertical ? q.y : q.x)
      const i = p.findIndex((q, k) => k > 0 && m(q) === m(p[k - 1]!))
      return `${p.length}:${((m(p[i]!) - m(p[0]!)) / (m(p.at(-1)!) - m(p[0]!))).toFixed(2)}`
    })
}

describe('cluster-exit siblings (#3233)', () => {
  afterEach(() => setTrebuchetMetrics(false))

  // mermaid@12.3.0 (scripts/lib/oracle-layout.ts): four points each, bends at
  // 0.68, 0.16, 0.68, 0.68 and 0.84 of the way; #1, #3 and #4 share a row.
  it('share the bend rows mermaid@12.3.0 draws, TD and BT', () => {
    const real = ['4:0.68', '4:0.16', '4:0.68', '4:0.68', '4:0.84']
    expect(bends(FIVE)).toEqual(real)
    expect(bends(FIVE.replace('TD', 'BT'))).toEqual(real)
  })

  it('keeps the edge label on the straightened line', () => {
    setTrebuchetMetrics(true)
    const g = layoutFlowchartSync(parseMermaid(FIVE), {
      fontSizes: { nodeLabel: 16 },
      layoutEdgeLabelFontSize: 16,
      mermaidLabelBoxes: true,
    } as never)
    const toT = g.edges.filter((x) => x.target === 'T')
    // #2 keeps ELK's own Z (no end jog), so its label stays beside the target's line.
    for (const e of toT.filter((_, i) => i !== 1)) {
      expect(e.labelPosition!.x).toBeCloseTo(e.points[0]!.x, 6)
    }
    expect(toT[1]!.labelPosition!.x).toBeCloseTo(toT[1]!.points.at(-1)!.x, 0)
  })
})

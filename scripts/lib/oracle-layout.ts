/**
 * Reads a flowchart layout back out of real mermaid.js (headless Chromium) in the
 * @zombie-mermaid/elk-layout output shape, for scripts/elk-layout-oracle.ts. Node w/h come
 * from the shape's getBBox (rect, polygon, path...); edge points from the path's data-points.
 */
import {
  startRealMermaid,
  renderRealMermaidSvg,
  type RealMermaidSession,
} from './real-mermaid.ts'
import { readOracleDom } from './oracle-dom.ts'

export interface LNode {
  id: string
  x: number
  y: number
  w: number
  h: number
  label: string
  lines?: string[]
}
export interface LEdge {
  id: string
  from: string
  to: string
  pts: [number, number][]
  label?: string
  lw?: number
  lh?: number
  arrowStart?: boolean
  arrowEnd?: boolean
}
export interface Layout {
  dir: string
  nodes: LNode[]
  edges: LEdge[]
  /** Subgraph frames (centre and size); absent when there are none. */
  groups?: { id: string; x: number; y: number; w: number; h: number }[]
}

export async function oracleLayout(
  s: RealMermaidSession,
  src: string,
  id = 'orc',
): Promise<Layout> {
  const svg = await renderRealMermaidSvg(s, id, src)
  const dir =
    /^\s*(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)/m.exec(src)?.[1] ?? 'TD'
  const out = await s.page.evaluate(readOracleDom, svg)
  const edges: LEdge[] = out.edges.map((e) => {
    const m = /L[_-](.+)[_-](.+?)[_-]\d+$/.exec(e.di || e.id)
    return {
      id: e.di || e.id,
      from: m?.[1] ?? '?',
      to: m?.[2] ?? '?',
      pts: e.pts,
    }
  })
  // edgeLabel groups are emitted in edge order
  out.labels.forEach((l, i) => {
    if (edges[i] && l.text)
      Object.assign(edges[i]!, { label: l.text, lw: l.w, lh: l.h })
  })
  return {
    dir,
    nodes: out.nodes,
    edges,
    ...(out.groups.length ? { groups: out.groups } : {}),
  }
}

export { startRealMermaid }

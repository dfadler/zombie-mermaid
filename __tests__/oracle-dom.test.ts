// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { readOracleDom } from '../scripts/lib/oracle-dom.ts'

// Jsdom has no layout: every shape measures 40x20.
;(SVGElement.prototype as unknown as { getBBox: () => object }).getBBox =
  () => ({
    width: 40,
    height: 20,
  })

const node = (id: string, inner = '') =>
  `<g class="node default" id="r-flowchart-${id}-0"><rect/><text>${id}</text>${inner}</g>`

describe('readOracleDom (#3249)', () => {
  it('reads a plain node position from its own transform', () => {
    const { nodes } = readOracleDom(
      `<svg><g class="nodes"><g class="node default" id="r-flowchart-A-0" transform="translate(10, 20)"><rect/><text>A</text></g></g></svg>`,
    )
    expect(nodes).toEqual([{ id: 'A', x: 10, y: 20, w: 40, h: 20, label: 'A' }])
  })

  it('reads a click node position from the wrapping <a>, whose g.node has no transform', () => {
    const { nodes } = readOracleDom(
      `<svg><a href="./" transform="translate(88, 36)">${node('Docs')}</a></svg>`,
    )
    expect(nodes).toMatchObject([{ id: 'Docs', x: 88, y: 36 }])
  })

  it('reads a frame by its subgraph id, its box from the rect, and skips one with no rect', () => {
    const { groups } = readOracleDom(
      `<svg id="q-1"><g class="clusters">` +
        `<g class="cluster" id="q-1-In-ner"><rect x="36" y="63" width="200" height="120"/></g>` +
        `<g class="cluster" id="other"><rect x="0" y="0" width="10" height="20"/></g>` +
        `<g class="cluster" id="q-1-none"/></g></svg>`,
    )
    expect(groups).toEqual([
      { id: 'In-ner', x: 136, y: 123, w: 200, h: 120 },
      { id: 'other', x: 5, y: 10, w: 10, h: 20 },
    ])
  })

  it('reads edge routes and labels', () => {
    const pts = btoa(
      JSON.stringify([
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ]),
    )
    const out = readOracleDom(
      `<svg><path class="flowchart-link" id="e" data-id="L_A_B_0" data-points="${pts}"/>` +
        `<g class="edgeLabel">yes<foreignObject width="30" height="12"/></g></svg>`,
    )
    expect(out.edges).toEqual([
      {
        id: 'e',
        di: 'L_A_B_0',
        pts: [
          [1, 2],
          [3, 4],
        ],
      },
    ])
    expect(out.labels).toEqual([{ text: 'yes', w: 30, h: 12 }])
  })

  it('falls back to the circle parent, then to 0x0, when the shape measures nothing', () => {
    const { nodes } = readOracleDom(
      `<svg><g class="node" id="start" transform="translate(1, 2)"><rect data-empty="1"/><g><circle/></g></g>` +
        `<g class="node" id="bare" transform="translate(3, 4)"></g></svg>`,
    )
    expect(nodes).toMatchObject([
      { id: 'start', w: 40, h: 20 },
      { id: 'bare', w: 0, h: 0 },
    ])
  })

  it('keeps an id that is not a flowchart-<id>-<n> and an edge label without a foreignObject', () => {
    const out = readOracleDom(
      `<svg><g class="node" id="plain" transform="translate(1, 2)"><rect/></g>` +
        `<g class="edgeLabel">x</g>` +
        `<path class="flowchart-link" id="only-id" data-points="${btoa('[]')}"/></svg>`,
    )
    expect(out.nodes[0]!.id).toBe('plain')
    expect(out.labels).toEqual([{ text: 'x', w: 0, h: 0 }])
    expect(out.edges).toEqual([{ id: 'only-id', pts: [], di: '' }])
  })
})

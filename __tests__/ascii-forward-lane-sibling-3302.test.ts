/**
 * #3302: in an LR feedback cycle the bare package drew `n0 -.->|q| n1` with a
 * path that revisits a cell (`(2,5) (3,5) (3,8) (3,5) (4,5)`): a stub down the
 * gap and back, with `q` on the stub. The edge was the lane sibling of the back
 * edge `n1 --> n0`, declared first, which had gone round the diagram; between
 * two adjacent nodes a lane has one gap column and folds back on itself.
 * mermaid@12.3.0 draws one clean route per edge, `q` on the edge's own run.
 *
 * A forward edge whose lead went round now takes the direct route. Both with
 * and without a layout provider (the provider's routes were already clean).
 * SVG has no analogue: these are grid paths.
 */
import { describe, expect, it } from 'vitest'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import {
  DEFAULT_ASCII_THEME,
  renderMermaidASCII,
} from '../packages/ascii-renderer/src/index.ts'
import { renderGraphAscii } from '../packages/ascii-renderer/src/flowchart.ts'
import { pathCells } from '../packages/ascii-renderer/src/grid-occupancy.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0["011lyBqc"]
  n1("P9PWY9")
  n2(["8e0i1"])
  n3("P")
  n3 -.-> n0
  n1 --> n0
  n0 -.->|q| n1
  n0 --> n3
`

/** Each edge's grid path as cell keys, by `from>to`. */
const routes = (src: string, hints: boolean): Map<string, string[]> => {
  const out = new Map<string, string[]>()
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    renderGraphAscii(
      parseMermaid(src),
      {
        useAscii: false,
        paddingX: 5,
        paddingY: 5,
        boxBorderPadding: 1,
        graphDirection: 'TD',
      },
      'none',
      DEFAULT_ASCII_THEME,
      { layoutHints: true },
      {
        afterDraw: (g) => {
          for (const e of g.edges)
            out.set(
              `${e.from.name}>${e.to.name}`,
              pathCells(e.path).map((c) => `${c.x},${c.y}`),
            )
        },
      },
    )
  } finally {
    registerAsciiLayout(undefined)
  }
  return out
}

describe('no edge path revisits a cell in a feedback cycle (#3302)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['LR', 'RL', 'TD', 'BT']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider`, () => {
        const paths = routes(source(dir), hints)
        expect(paths.size).toBe(4)
        for (const [edge, cells] of paths)
          expect(new Set(cells).size, edge).toBe(cells.length)
      })
    }
  }
})

describe('the forward edge of the pair takes the direct route (#3302)', () => {
  it('LR: n0 -.->|q| n1 is one straight run between the facing faces', () => {
    const cells = routes(source('LR'), false).get('n0>n1')!
    // One row, left to right, from n0's right face to n1's left face.
    expect(new Set(cells.map((c) => c.split(',')[1])).size).toBe(1)
    const xs = cells.map((c) => Number(c.split(',')[0]))
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
  })

  for (const [dir, run] of [
    ['LR', /┄q┄►│/],
    ['RL', /│◄┄q┄/],
  ] as const) {
    it(`${dir}: q sits on that run, on the row of its arrowhead`, () => {
      expect(renderMermaidASCII(source(dir), { colorMode: 'none' })).toMatch(
        run,
      )
    })
  }

  it('a back edge that took the gap keeps its sibling on a lane', () => {
    // `c --> a` runs straight through the gap, so `a --> c` stays off it and
    // enters c from below, as before.
    const out = renderMermaidASCII(
      'flowchart LR\n  a --> a\n  c --> a\n  a --> c\n  a --> d\n  d --> a',
      { colorMode: 'none' },
    )
    const paths = routes(
      'flowchart LR\n  a --> a\n  c --> a\n  a --> c\n  a --> d\n  d --> a',
      false,
    )
    expect(out).toContain('◄')
    expect(paths.get('a>c')!.length).toBeGreaterThan(paths.get('c>a')!.length)
  })
})

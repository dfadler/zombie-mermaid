/**
 * #3313: in the bare package `n2 -.->|AaaA0a| n0` and `n2 -.-> n1` ran along
 * one row as a single stroke, so the label had no run of its own and slid to
 * the row below. mermaid@12.3.0 draws the two as separate paths, the label on
 * its edge's run (`(434,101) (414,101) (414,25) (182,25) (182,55) (162,55)`).
 *
 * An edge that would run along an earlier labelled edge out of the same source
 * is now re-routed off it. Both with and without a layout provider (the
 * provider's routes were already separate). SVG has no analogue: these are
 * grid paths.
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
  n0("U45")
  n1("7P09")
  n2["AjVayuy"]
  n3(["2muou31L"])
  n3 --> n0
  n3 --> n2
  n2 --> n3
  n2 -.->|AaaA0a| n0
  n3 --> n1
  n2 -.-> n1
`

/** Each edge's grid cells, in declaration order, as `from>to`. */
const routes = (src: string, hints: boolean): [string, string[]][] => {
  const out: [string, string[]][] = []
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
            out.push([
              `${e.from.name}>${e.to.name}`,
              pathCells(e.path).map((c) => `${c.x},${c.y}`),
            ])
        },
      },
    )
  } finally {
    registerAsciiLayout(undefined)
  }
  return out
}

/** Cells two routes share past the first bend of the labelled one. */
const sharedRun = (labelled: string[], other: string[]): number => {
  const mine = new Set(other)
  // Skip the stem out of the shared port: the cells up to the first turn.
  const [x0, y0] = labelled[0]!.split(',')
  const stem = labelled.findIndex((c) => {
    const [x, y] = c.split(',')
    return x !== x0 && y !== y0
  })
  return labelled.slice(Math.max(stem, 1)).filter((c) => mine.has(c)).length
}

describe('an edge keeps off a labelled sibling edge’s run (#3313)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['RL', 'LR']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider: the two dotted edges share no run`, () => {
        const paths = new Map(routes(source(dir), hints))
        expect(
          sharedRun(paths.get('n2>n0')!, paths.get('n2>n1')!),
        ).toBeLessThan(2)
      })
    }
  }

  it('RL: the label sits on its edge’s run, not on a row beside it', () => {
    const rows = renderMermaidASCII(source('RL'), { colorMode: 'none' }).split(
      '\n',
    )
    const row = rows.find((r) => r.includes('AaaA0a'))!
    expect(row).toMatch(/┄AaaA0a┄/)
  })

  it('LR: the same', () => {
    const rows = renderMermaidASCII(source('LR'), { colorMode: 'none' }).split(
      '\n',
    )
    expect(rows.find((r) => r.includes('AaaA0a'))).toMatch(/┄AaaA0a┄/)
  })
})

describe('routes the re-route leaves alone (#3313)', () => {
  it('an unlabelled fan-out keeps its two plain strokes', () => {
    const out = renderMermaidASCII('graph LR\n  A --> B\n  A --> C', {
      colorMode: 'none',
    })
    expect(out).toContain('┌──►│ B │')
    expect(out).toContain('└──►│ C │')
  })

  it('a labelled edge and a sibling into the same target are a lane group, not this', () => {
    const paths = routes('flowchart LR\n  A -->|x| B\n  A --> B', false)
    expect(paths).toHaveLength(2)
    for (const [, cells] of paths)
      expect(new Set(cells).size).toBe(cells.length)
  })

  it('with no clear route off the run the edge keeps the one it had', () => {
    // B sits right behind the labelled run's only free row: every detour for
    // `A --> C` is blocked, and it must not be drawn through a node.
    const src =
      'flowchart LR\n  A -->|lab| D\n  A --> C\n  B --> D\n  A --> B\n  C --> D'
    const out = renderMermaidASCII(src, { colorMode: 'none' })
    for (const t of ['A', 'B', 'C', 'D', 'lab']) expect(out).toContain(t)
    for (const [, cells] of routes(src, false))
      expect(cells.length).toBeGreaterThan(1)
  })
})

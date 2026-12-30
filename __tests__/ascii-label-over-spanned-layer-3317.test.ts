/**
 * #3317 (provider, horizontal flows): the label of an edge that spans layers
 * was centred on its run. mermaid@12.3.0 lays such a label out in the middle
 * layer the edge spans (the source-side one of two), so it sits at the flow
 * position of that layer's nodes: RL seed 12's `63B4` at x 658, the x of
 * `3yyrnb0d`; seed 25's `4` at x 355, the x of `RSd`.
 *
 * The provider names a node of that layer (`AsciiEdgeHint.labelOver`) and the
 * label line becomes the stretch of the run across that node's columns, when
 * the label fits there and no other edge crosses it. Without a provider there
 * is no hint and nothing changes. SVG has no analogue: its label positions
 * are ELK's own.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import {
  asciiLayoutProvider,
  buildHints,
} from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints: boolean): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

/** Twice the centre column of `text` on its row (doubled, so a half cell stays whole). */
const centre2 = (rows: string[], text: string): number => {
  const row = rows.find((r) => r.includes(text))!
  return 2 * row.indexOf(text) + text.length - 1
}

/** Twice the centre column of the box that holds node `text`, read off its top border. */
const boxCentre2 = (rows: string[], text: string): number => {
  const mid = rows.findIndex((r) => r.includes(text))
  const at = rows[mid]!.indexOf(text)
  const top = rows.findLast((r, i) => i < mid && r[at] === '─')!
  const left = Math.max(top.lastIndexOf('┌', at), top.lastIndexOf('╭', at))
  const right = top.slice(at).search(/[┐╮]/) + at
  return left + right
}

/** Label and node centres are a cell apart at most (an even width has no middle cell). */
const over = (rows: string[], label: string, node: string): void => {
  expect(
    Math.abs(centre2(rows, label) - boxCentre2(rows, node)),
  ).toBeLessThanOrEqual(2)
}

const seed12 = (dir: string): string => `flowchart ${dir}
  n0(["3yyrnb0d"])
  n1["xUlLMQ"]
  n2(["MHo"])
  n3("FvE0Z3vi")
  n4("QAV6h4ti")
  n5("v94mID6Z")
  n2 ---|0| n4
  n5 ==> n0
  n3 -->|63B4| n2
  n3 ---|JwKB0r2c| n0
  n0 -.->|y1RSQ58Y| n2
`
const seed25 = (dir: string): string => `flowchart ${dir}
  n0("j7I9GBD5")
  n1("RSd")
  n2["09"]
  n3["U07A7"]
  n4(["hJhk"])
  n5["TfQ3fe14"]
  n2 ---|k| n1
  n5 ==>|y| n4
  n0 ==>|y075v4| n2
  n2 -->|4| n3
  n2 ---|8bS4tXe| n4
  n5 ---|0k| n2
  n1 -->|key| n3
`
/** `lab` spans the `n` layers of a chain. */
const chain = (dir: string, n: number, label = 'lab'): string => {
  const ids = ['A', ...'BCDE'.slice(0, n), 'Z']
  return `flowchart ${dir}\n  ${ids.join(' --> ')}\n  A -->|${label}| Z\n`
}

describe('a label of an edge that spans layers sits over the middle layer (#3317)', () => {
  for (const dir of ['LR', 'RL']) {
    it(`${dir} seed 12: \`63B4\` over \`3yyrnb0d\` (mermaid@12.3.0: x 658 = the node's x)`, () => {
      const rows = draw(seed12(dir), true)
      over(rows, '63B4', '3yyrnb0d')
      // Still on its own run, a stroke cell each side.
      expect(rows.find((r) => r.includes('63B4'))).toMatch(/─63B4─/)
    })

    it(`${dir} seed 25: \`4\` over \`RSd\` (x 355), \`y\` over \`09\` (x 654)`, () => {
      const rows = draw(seed25(dir), true)
      const row = rows.find((r) => r.includes('─4─'))!
      expect(
        Math.abs(2 * row.indexOf('─4─') + 2 - boxCentre2(rows, 'RSd')),
      ).toBeLessThanOrEqual(2)
      const thick = rows.find((r) => r.includes('━y━'))!
      expect(
        Math.abs(2 * thick.indexOf('━y━') + 2 - boxCentre2(rows, '09')),
      ).toBeLessThanOrEqual(2)
    })

    // mermaid@12.3.0, `A --> B --> C --> Z` plus `A -->|lab| Z`: `lab` at x 280
    // (LR) and 472 (RL), the x of `B` both times; with four layers between, at
    // 472 and 664, the x of `C`.
    it(`${dir}: one layer between, over it; two, over the source-side one; four, over the second`, () => {
      over(draw(chain(dir, 1), true), 'lab', 'B')
      over(draw(chain(dir, 2), true), 'lab', 'B')
      over(draw(chain(dir, 3), true), 'lab', 'C')
      over(draw(chain(dir, 4), true), 'lab', 'C')
    })
  }

  it('a label wider than the layer stays centred on its run', () => {
    const row = draw(chain('LR', 2, 'a longer label'), true).find((r) =>
      r.includes('a longer label'),
    )!
    const [, before, after] = /├(─+)a longer label(─+)►/.exec(row)!
    expect(Math.abs(before!.length - after!.length)).toBeLessThanOrEqual(1)
  })

  it('a stretch another edge crosses is left alone: `MQ` stays beside the crossing, not on it', () => {
    const rows = draw(
      `flowchart LR
  n0["5Je5"]
  n1["q4uh2"]
  n2["ylj73hw"]
  n2 ---|4B7t| n1
  n0 ---|866r3q| n2
  n2 -->|3jRA| n0
  n2 -->|DUTr2J0| n1
  n0 ---|Pp| n0
  n1 ---|MQ| n0
  n0 -.-> n1
  n1 ==>|4| n1
`,
      true,
    )
    expect(rows.find((r) => r.includes('MQ'))).toMatch(/─MQ─┼─/)
  })

  it('a vertical flow keeps its label beside the stroke', () => {
    const rows = draw(chain('TD', 1), true)
    expect(rows.find((r) => r.includes('lab'))).toMatch(/│ +B +│ +lab$/)
  })

  it('without a provider nothing moves: `lab` keeps its place off the middle node', () => {
    const rows = draw(chain('LR', 2), false)
    expect(rows.filter((r) => r.includes('lab'))).toHaveLength(1)
    expect(draw(chain('LR', 2), false)).toEqual(rows)
    expect(rows).not.toEqual(draw(chain('LR', 2), true))
  })
})

describe('`labelOver`: the node whose layer holds the label (#3317)', () => {
  const hints = (src: string) =>
    asciiLayoutProvider.graph!(parseMermaid(src))!.edges

  it('seed 12: `63B4` over `n0`, `JwKB0r2c` over `n5`; a label in a gap and an unlabelled edge have none', () => {
    const edges = hints(seed12('RL'))
    const of = (from: string, to: string) =>
      edges.find((e) => e.from === from && e.to === to)!
    expect(of('n3', 'n2').labelOver).toBe('n0')
    expect(of('n3', 'n0').labelOver).toBe('n5')
    expect(of('n0', 'n2')).not.toHaveProperty('labelOver')
    expect(of('n5', 'n0')).not.toHaveProperty('labelOver')
  })

  it('a vertical flow has no hint: nothing reads it there', () => {
    const edges = hints(chain('TD', 1))
    expect(
      edges.find((e) => e.from === 'A' && e.to === 'Z'),
    ).not.toHaveProperty('labelOver')
  })

  it('an id that names no node is ignored: no throw, the label centred on its run', () => {
    const src = 'flowchart LR\n  A -->|lbl| B\n  B --> C\n  A -->|long way| C\n'
    const withOver = (id?: string): string[] => {
      registerAsciiLayout({
        graph: (g) => {
          const h = asciiLayoutProvider.graph!(g)!
          return {
            ...h,
            edges: h.edges.map(({ labelOver: _, ...e }) =>
              id === undefined ? e : { ...e, labelOver: id },
            ),
          }
        },
      })
      try {
        return renderMermaidASCII(src, { colorMode: 'none' }).split('\n')
      } finally {
        registerAsciiLayout(undefined)
      }
    }
    const unknown = withOver('nope')
    expect(unknown.join('\n').split('long way')).toHaveLength(2)
    expect(unknown.join('\n').split('lbl')).toHaveLength(2)
    // Same as with no hint at all.
    expect(unknown).toEqual(withOver())
    // A real id still renders, the label drawn once.
    expect(withOver('B').join('\n').split('long way')).toHaveLength(2)
  })

  it('`buildHints` passes the id through', () => {
    const box = (id: string, cx: number) => ({ id, cx, cy: 0, w: 10, h: 10 })
    const { edges } = buildHints(
      [box('a', 0), box('b', 100), box('c', 200)],
      [
        {
          from: 'a',
          to: 'c',
          points: [
            { x: 5, y: 0 },
            { x: 195, y: 0 },
          ],
          labelOver: 'b',
        },
        {
          from: 'a',
          to: 'b',
          points: [
            { x: 5, y: 0 },
            { x: 95, y: 0 },
          ],
        },
      ],
      'LR',
    )
    expect(edges[0]!.labelOver).toBe('b')
    expect(edges[1]).not.toHaveProperty('labelOver')
  })
})

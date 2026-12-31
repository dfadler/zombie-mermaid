/**
 * #3362 (provider, horizontal flows): a labelled edge past a chain was one
 * straight stroke. mermaid@12.3.0 lays the label out beside the row and takes
 * the edge to it and back: `A --> B --> C` plus `A -->|lab| C` is
 * `[164,79] [184,79] [184,113] [376,113] [376,79] [396,79]`, a bump 34 px
 * deep with `lab` at (276, 108) on the low run (headless,
 * `scripts/lib/real-mermaid.ts`).
 *
 * The provider gives the route's steps (`AsciiEdgeHint.steps`) for every
 * flowchart; a step of one text row out beside the source and one back beside
 * the target is drawn along the ends' border row, two rows on the gap row past
 * it, with the label on that run. Without a provider there are no steps and
 * nothing changes. SVG has no analogue (its routes are ELK's own); its
 * snapshots pin the pair.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import type { AsciiEdgeHint } from '@zombie-mermaid/ascii-renderer'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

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

/** Renders with the bundled provider's hints, the steps of every edge replaced. */
const drawWithSteps = (
  src: string,
  steps: (h: AsciiEdgeHint) => AsciiEdgeHint['steps'],
): string[] => {
  registerAsciiLayout({
    graph: (g) => {
      const h = asciiLayoutProvider.graph!(g)!
      return {
        ...h,
        edges: h.edges.map(({ steps: _, ...e }) => {
          const s = steps({ ...e, steps: _ })
          return s ? { ...e, steps: s } : e
        }),
      }
    },
  })
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const chain = (dir: string): string =>
  `flowchart ${dir}\n  A --> B --> C\n  A -->|lab| C\n`

const back = (dir: string): string =>
  `flowchart ${dir}\n  A --> B --> C\n  C -->|lab| A\n`

const FRAME = `flowchart LR
  subgraph S
    a
  end
  S --> B --> C
  S -->|lab| C
`

const LANE_PAIR = `flowchart LR
  subgraph S
    a
  end
  S -->|longer one0| E
  D -->|longer one1| C
  C -->|x2| D
  S --> D
`

const TWO = `flowchart LR
  A --> B --> C
  A -->|lab| C
  A -->|second| C
`

/** mermaid@12.3.0: `Z65r` dips 18 px and `n0Gd5` 58 px, both below the row, out of `nbD` into `valueOf`. */
const NESTED = `flowchart LR
  n0("valueOf")
  n1("UR")
  n2["nbD"]
  n0 ==>|33| n1
  n2 ==>|Ccf87z| n1
  n2 -->|Z65r| n0
  n2 ---|0N74HO02| n1
  n2 ==>|n0Gd5| n0
  n1 ---|B0Om5q4n| n0
`

describe('a labelled edge past a chain is a bump with its label on the run (#3362)', () => {
  it('LR with a layout provider: out of the lower port, along the border row, back up into the target', () => {
    expect(draw(chain('LR'), true)).toEqual([
      '          ┌───┐',
      '          │   │',
      '       ┌─►│ B ├──┐',
      '       │  │   │  │',
      '┌───┐  │  └───┘  │  ┌───┐',
      '│   ├──┘         └─►│   │',
      '│ A │               │ C │',
      '│   ├──┐          ┌►│   │',
      '└───┘  └───lab────┘ └───┘',
    ])
  })

  it('RL with a layout provider: the mirror', () => {
    expect(draw(chain('RL'), true)).toEqual([
      '          ┌───┐',
      '          │   │',
      '       ┌──┤ B │◄─┐',
      '       │  │   │  │',
      '┌───┐  │  └───┘  │  ┌───┐',
      '│   │◄─┘         └──┤   │',
      '│ C │               │ A │',
      '│   │◄┐          ┌──┤   │',
      '└───┘ └────lab───┘  └───┘',
    ])
  })

  // mermaid@12.3.0: `[396,79] [376,79] [376,113] [184,113] [184,79] [164,79]`,
  // out of C's left face, along under B, into A's right face.
  it('a back edge is the same bump the other way, LR and RL', () => {
    expect(draw(back('LR'), true).slice(4)).toEqual([
      '┌───┐  │  └───┘  │  ┌───┐',
      '│   ├──┘         └─►│   │',
      '│ A │               │ C │',
      '│   │◄─┐         ┌──┤   │',
      '└───┘  └───lab───┘  └───┘',
    ])
    expect(draw(back('RL'), true).slice(4)).toEqual([
      '┌───┐  │  └───┘  │  ┌───┐',
      '│   │◄─┘         └──┤   │',
      '│ C │               │ A │',
      '│   ├──┐         ┌─►│   │',
      '└───┘  └───lab───┘  └───┘',
    ])
  })

  // mermaid@12.3.0: `[212,91] [232,91] [232,113] [424,113] [424,79] [444,79]`,
  // out of the frame, along under B; `B --> C` keeps its own port.
  it("a frame's exit is a bump outside the wall, apart from the edge through B", () => {
    expect(draw(FRAME, true)).toEqual([
      '┌───────┐    ┌───┐',
      '│   S   │    │   │',
      '│       ├───►│ B ├──┐',
      '│       │    │   │  │',
      '│ ┌───┐ │    └───┘  │  ┌───┐',
      '│ │   │ │           │  │   │',
      '│ │ a │ ├───┐       ├─►│ C │',
      '│ │   │ │   │       │  │   │',
      '│ └───┘ │   └─lab───┘  └───┘',
      '│       │',
      '└───────┘',
    ])
  })

  // mermaid@12.3.0: `lab` straight, `second` `[164,120] [184,120] [184,158]
  // [376,158] [376,120] [396,120]`, a row past the border row. `B --> C` comes
  // down into C from above, which is not a bump further out below.
  it('a second labelled edge past the chain runs on the gap row past the border', () => {
    expect(draw(TWO, true).slice(4)).toEqual([
      '┌───┐  │  └───┘  │  ┌───┐',
      '│   ├──┘         └─►│   │',
      '│ A ├──────lab─────►│ C │',
      '│   ├──┐         ┌─►│   │',
      '└───┘  │         │  └───┘',
      '       │         │',
      '       └─second──┘',
    ])
  })

  // Generator seed 19, sample 39. mermaid@12.3.0 dips `91` 33 px under the
  // row. The dotted `55` into the same node makes the style-conflict pass
  // route `91` again with cells blocked; the bump must survive that.
  it('a bump survives the style-conflict reroute', () => {
    const rows = draw(
      `flowchart LR
  n0("v2BMGx")
  n1("6X54Q")
  n2["XdbLP9d"]
  n3(["a9Ed6H8K"])
  n4["6je51eZ"]
  n4 -.->|6108186| n3
  n0 ---|40AiWa| n2
  n3 ---|z9S0L| n0
  n2 -.->|55| n1
  n1 ---|91| n0
`,
      true,
    )
    expect(rows.find((r) => r.includes('91'))).toMatch(/└─+91─+┘/)
  })

  // The back edge of a reciprocal pair on one row is a later parallel lane, so
  // its route has to place its label. With a frame anywhere in the graph, or a
  // two-line label on the pair, the two are lanes. mermaid@12.3.0 bumps `x2`
  // down with its label on the run.
  const LANE_PAIRS = [
    [
      'beside a frame',
      LANE_PAIR,
      /└─+x2─+┘/,
    ],
    [
      'beside a two-line label',
      `flowchart LR
  A --> B --> C
  A -->|one<br/>two| C
  C -->|x2| A
`,
      /└─+x2─+┘/,
    ],
  ] as const
  for (const [name, src, run] of LANE_PAIRS) {
    it(`a later lane's bump keeps its label on the run, ${name}`, () => {
      expect(draw(src, true).find((r) => r.includes('x2'))).toMatch(run)
      expect(draw(src, false).join('\n')).toContain('x2')
    })
  }

  it('a back edge between neighbours has no room for a run', () => {
    const src = 'flowchart LR\n  A --> B\n  B -->|lab| A\n'
    const of = (rows?: number[]) => (h: AsciiEdgeHint) =>
      h.from === 'B'
        ? rows?.map((r, i) => ({ at: i === 0 ? 0.1 : 0.9, rows: r }))
        : h.steps
    expect(drawWithSteps(src, of([1, -1]))).toEqual(drawWithSteps(src, of()))
  })

  it('the provider gives the two steps: a row out beside the source, a row back beside the target', () => {
    const hint = asciiLayoutProvider.graph!(
      parseMermaid(chain('LR')),
    )!.edges.find((e) => e.from === 'A' && e.to === 'C')!
    expect(hint.steps!.map((s) => s.rows)).toEqual([1, -1])
    expect(hint.steps![0]!.at).toBeLessThan(0.5)
    expect(hint.steps![1]!.at).toBeGreaterThan(0.5)
  })

  it('a bump two rows deep runs on the gap row past the border; the inner edge beside it stays straight', () => {
    const rows = draw(NESTED, true)
    const border = rows.findIndex((r) => r.startsWith('└──┬──┘'))
    const run = rows.findIndex((r) => r.includes('└━━n0Gd5━'))
    expect(run).toBe(border + 2)
    // Out of `nbD`'s face and back into `valueOf`'s, on one row.
    expect(rows[border - 1]).toMatch(/^│ {5}├━+┐.*┌━+►│ {9}│$/)
    // `Z65r` dips one row in mermaid; its return would share the outer
    // bump's corner cell in the one gap column, so it keeps its straight stroke.
    expect(rows[border - 2]).toContain('─Z65r─')
    expect(rows[border - 2]).toMatch(/►│ {9}│$/)
  })

  it("a node on the ends' own row has its border where the run would be: the route under the row stays", () => {
    const rows = draw(
      'flowchart LR\n  A -->|x| B --> C\n  A -->|lab| C\n',
      true,
    )
    // `B`'s bottom border is on the row a one-row bump would run along.
    expect(rows[4]).toMatch(/^└───┘ +│ +└───┘ +│ └───┘$/)
    expect(rows[6]).toMatch(/^ +└─+lab─+┘$/)
  })

  it('steps deeper than two rows, one-sided steps and no steps leave the stroke straight', () => {
    const straight = '│   ├──────lab─────►│   │'
    const of = (rows: number[]) => (h: AsciiEdgeHint) =>
      h.to === 'C' && h.from === 'A'
        ? rows.map((r, i) => ({ at: i === 0 ? 0.1 : 0.9, rows: r }))
        : h.steps
    expect(drawWithSteps(chain('LR'), of([3, -3]))).toContain(straight)
    expect(drawWithSteps(chain('LR'), of([1, -2]))).toContain(straight)
    expect(drawWithSteps(chain('LR'), of([1]))).toContain(straight)
    expect(drawWithSteps(chain('LR'), () => undefined)).toContain(straight)
    // The same hints with a one-row step out and back: the bump.
    expect(drawWithSteps(chain('LR'), of([1, -1]))).toContain(
      '└───┘  └───lab────┘ └───┘',
    )
  })

  // mermaid@12.3.0 with the labelled edge declared first: `B` is below the row
  // and the edge bumps up, `[164,58] [184,58] [184,25] [376,25] [376,58]
  // [396,58]`, `lab` at (276, 20).
  it('a bump towards the top runs along the top border row', () => {
    expect(
      draw('flowchart LR\n  A -->|lab| C\n  A --> B --> C\n', true).slice(0, 4),
    ).toEqual([
      '┌───┐  ┌───lab────┐ ┌───┐',
      '│   ├──┘          └►│   │',
      '│ A │               │ C │',
      '│   ├──┐         ┌─►│   │',
    ])
  })

  it("a node whose border is on the run's row keeps the stroke straight", () => {
    // `B` sits above the row: an upward step would run through its bottom border.
    const rows = drawWithSteps(chain('LR'), (h) =>
      h.from === 'A' && h.to === 'C'
        ? [
            { at: 0.1, rows: -1 },
            { at: 0.9, rows: 1 },
          ]
        : h.steps,
    )
    expect(rows).toContain('│   ├──────lab─────►│   │')
  })

  // mermaid@12.3.0: `9` is `[184,125] … [204,108] [416,108] … [436,125]`, 17 px
  // up, and `r2O32` 18 px down. The two nodes are neighbours with one gap
  // column between them: each edge keeps a straight stroke on a row of its own.
  it('between neighbours there is no room for a run: both labelled edges stay straight', () => {
    expect(
      draw(
        'flowchart LR\n  n2(["wt"])\n  n3(["u"])\n  n2 -->|9| n3\n  n2 ---|r2O32| n3\n',
        true,
      ),
    ).toEqual([
      ' ╭─────╮        ╭────╮',
      ' (     )───9───►(    )',
      ' (  wt )        ( u  )',
      ' (     )─r2O32──(    )',
      ' ╰─────╯        ╰────╯',
    ])
  })

  it('three steps, a decision at either end, and a run above the grid are not bumps', () => {
    const forced =
      (rows: number[]) =>
      (h: AsciiEdgeHint): AsciiEdgeHint['steps'] =>
        h.from === 'A' && h.to === 'C'
          ? rows.map((r, i) => ({ at: 0.1 + 0.4 * i, rows: r }))
          : h.steps
    const none = (h: AsciiEdgeHint): AsciiEdgeHint['steps'] =>
      h.from === 'A' && h.to === 'C' ? undefined : h.steps
    expect(drawWithSteps(chain('LR'), forced([1, -1, 1]))).toEqual(
      drawWithSteps(chain('LR'), none),
    )
    for (const src of [
      'flowchart LR\n  A{d} --> B --> C\n  A -->|lab| C\n',
      'flowchart LR\n  A --> B --> C{d}\n  A -->|lab| C\n',
      // `A` is on the first grid row: two rows up is off the grid.
      'flowchart LR\n  A -->|lab| C\n  A --> B --> C\n',
    ]) {
      const rows = src.includes('{d}') ? [1, -1] : [-2, 2]
      expect(drawWithSteps(src, forced(rows))).toEqual(drawWithSteps(src, none))
    }
  })

  // mermaid@12.3.0: `343` goes over the top (y 30) and `sZN57M` bumps 35 px up
  // under it, the two coming down 20 px apart. The grid has one gap column
  // there, so the inner edge keeps its straight stroke and `343` its place.
  it('an edge that bumps further out on the same side keeps the inner one straight', () => {
    const rows = draw(
      `flowchart LR
  n0("D6")
  n1(["0mtZ8"])
  n2("9")
  n3["d5112X"]
  n4{"1gARnS1n"}
  n4 ---|A4tD5a| n4
  n1 ---|96J| n1
  n3 -.->|sZN57M| n0
  n1 -->|343| n0
  n2 ==>|6Y5| n0
  n1 -->|661| n3
  n3 ---|8| n2
`,
      true,
    )
    expect(rows.find((r) => r.includes('343'))).toMatch(/┌─+343─+┐/)
    expect(rows.find((r) => r.includes('sZN57M'))).toMatch(/├┄+sZN57M┄+►│/)
  })

  it('an unlabelled edge is not a bump: `B4 --- iD` keeps its straight stroke', () => {
    const rows = draw(
      `flowchart LR
  n0(["ref"])
  n1["yc"]
  n2["iD"]
  n3("B4")
  n4["CvrYZYT"]
  n4 ==> n3
  n1 ---|KZ7| n2
  n3 --- n2
  n2 ---|ArrH34a| n1
  n2 --- n1
  n4 ==>|0| n0
  n3 -->|gun2cP0| n2
`,
      true,
    )
    expect(rows.find((r) => r.includes('KZ7'))).toMatch(
      /│ B4 ├─+┤ iD ├─+KZ7─+┤ yc │/,
    )
  })

  it('a deeper bump between other nodes does not hold this one back', () => {
    const rows = draw(`${NESTED}  X --> Y --> Z\n  X -->|lab| Z\n`, true)
    expect(rows.find((r) => r.includes('lab'))).toMatch(/┘ +└─+lab─+┘ └/)
    expect(rows.find((r) => r.includes('n0Gd5'))).toMatch(/└━+n0Gd5━+┘/)
  })

  it('ends on different rows are not a bump: `8BGFKE` keeps its Z', () => {
    const rows = draw(
      `flowchart LR
  n0["bC90E"]
  n1["T0EtsxR"]
  n2(["3E"])
  n3("Frs08x")
  n4(["key"])
  n4 -.-> n2
  n3 ==>|6qmg| n2
  n4 -.->|oIDH58| n0
  n4 ==>|8BGFKE| n0
  n4 -.->|L2qs0| n4
`,
      true,
    )
    expect(rows.find((r) => r.includes('8BGFKE'))).toContain('└━━8BGFKE━►│')
  })

  it("a frame's exit with a lane sibling and an edge into a frame keep their routes", () => {
    const exits = draw(
      `flowchart LR
  subgraph S
    a --> b
  end
  b -->|one| c
  b -->|two| c
  S -->|three| d
  S -->|four| d
  c --> d
`,
      true,
    )
    expect(exits.find((r) => r.includes('four'))).toMatch(/├─+four─+┼─+►│/)
  })

  it('a vertical flow is not a bump', () => {
    const td = draw(chain('TD'), true)
    expect(td.join('\n').split('lab')).toHaveLength(2)
    expect(td.find((r) => r.includes('lab'))).not.toMatch(/[─└┘]lab/)
  })

  it('without a provider nothing moves: the edge runs under the row from the bottom faces', () => {
    const rows = draw(chain('LR'), false)
    expect(rows.at(-1)).toBe('  └────────lab────────┘')
    expect(rows).not.toEqual(draw(chain('LR'), true))
  })
})

describe('snapshots: both renderers (#3362)', () => {
  for (const [name, src] of [
    ['chain LR', chain('LR')],
    ['chain RL', chain('RL')],
    ['nested LR', NESTED],
    ['back edge LR', back('LR')],
    ['frame exit LR', FRAME],
    ['two labelled LR', TWO],
    ['lane pair beside a frame', LANE_PAIR],
  ] as const) {
    it(`${name} ASCII with a layout provider`, () => {
      expect(draw(src, true).join('\n')).toMatchSnapshot()
    })
    it(`${name} ASCII without a layout provider`, () => {
      expect(draw(src, false).join('\n')).toMatchSnapshot()
    })
    it(`${name} SVG`, () => {
      expect(renderMermaidSVG(src)).toMatchSnapshot()
    })
  }
})

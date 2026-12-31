/**
 * #3362 (provider, vertical flows): a labelled edge past a chain was one
 * straight stroke. mermaid@12.3.0 takes it sideways and back: `A --> B --> C`
 * plus `A -->|lab| C` is `[174,60] [174,80] [216,80] [216,168] [174,168]
 * [174,188]` with `lab` at (211, 120) on the run; BT is the mirror (headless,
 * `scripts/lib/real-mermaid.ts`). A run of up to two step rows is drawn on the
 * ends' border column, three or four on the gap column past it. Without a
 * provider there are no steps and nothing changes. SVG has no analogue (its
 * routes are ELK's own); its snapshots pin the pair.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import type { AsciiEdgeHint } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (src: string): string[] =>
  renderMermaidASCII(src, { colorMode: 'none' })
    .split('\n')
    .map((l) => l.trimEnd())

const draw = (src: string, hints: boolean): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return render(src)
  } finally {
    registerAsciiLayout(undefined)
  }
}

/**
 * Renders with the provider's hints, the steps of the edge `from`>`to` replaced
 * by `rows` (undefined: no steps).
 */
const forced = (
  src: string,
  rows: number[] | undefined,
  from = 'A',
  to = 'C',
): string[] => {
  registerAsciiLayout({
    graph: (g) => {
      const h = asciiLayoutProvider.graph!(g)!
      return {
        ...h,
        edges: h.edges.map((e): AsciiEdgeHint => {
          if (e.from !== from || e.to !== to) return e
          const { steps: _, ...rest } = e
          return rows
            ? { ...rest, steps: rows.map((r, i) => ({ at: i / 2, rows: r })) }
            : rest
        }),
      }
    },
  })
  try {
    return render(src)
  } finally {
    registerAsciiLayout(undefined)
  }
}

const chain = (dir: string, label = 'lab'): string =>
  `flowchart ${dir}\n  A --> B --> C\n  A -->|${label}| C\n`

/** The labelled edge declared first: mermaid@12.3.0 bumps it to the left. */
const LEFT = 'flowchart TD\n  A -->|lab| C\n  A --> B --> C\n'

describe('a labelled edge past a chain bumps sideways in a vertical flow (#3362)', () => {
  it('TD with a layout provider: out of the bottom, down the border column, back into the target', () => {
    expect(draw(chain('TD'), true)).toEqual([
      '      ┌───┐',
      '      │   │',
      '      │ A │',
      '      │   │',
      '      └┬─┬┘',
      '       │ │',
      '       │ │',
      '   ┌───┘ └┐',
      '   │      │',
      '   ▼      │',
      '┌─────┐   │',
      '│     │   │',
      '│  B  │  lab',
      '│     │   │',
      '└──┬──┘   │',
      '   │      │',
      '   │      │',
      '   └───┐  │',
      '       │ ┌┘',
      '       ▼ ▼',
      '      ┌───┐',
      '      │   │',
      '      │ C │',
      '      │   │',
      '      └───┘',
    ])
  })

  it('BT with a layout provider: the mirror', () => {
    const rows = draw(chain('BT'), true)
    expect(rows[12]).toBe('│  B  │  lab')
    expect(rows).toContain('   ┌───┘  │')
    expect(rows).toContain('       │ └┐')
  })

  it('a bump three rows deep runs on the gap column past the border', () => {
    const rows = draw(chain('TD', 'a longer label'), true)
    expect(rows).toContain('   ┌───┘ └─────────┐')
    expect(rows).toContain('│  B  │     a longer label')
  })

  it('a bump to the left runs on the left border column', () => {
    const rows = draw(LEFT, true)
    expect(rows).toContain('┌┘ └──┐')
    expect(rows).toContain('lab ┌───┐')
  })

  it('a label of two lines stays whole on the run', () => {
    const rows = draw(chain('TD', 'one<br/>two'), true)
    expect(rows).toContain('│  B  │  one')
    expect(rows).toContain('│     │  two')
  })

  it('without a provider nothing moves', () => {
    const rows = draw(chain('TD'), false)
    expect(rows).toContain(' │ ┌lab┘')
  })

  it.each([
    ['one step', chain('TD'), [2]],
    ['three steps', chain('TD'), [2, -2, 2]],
    ['five rows deep', chain('TD'), [5, -5]],
    ['steps that differ out and back', chain('TD'), [2, -3]],
    [
      'an unlabelled edge',
      'flowchart TD\n  A --> B --> C\n  A --> C\n',
      [2, -2],
    ],
    [
      'a decision at the source',
      'flowchart TD\n  A{d} --> B --> C\n  A -->|lab| C\n',
      [2, -2],
    ],
    [
      'a decision at the target',
      'flowchart TD\n  A --> B --> C{d}\n  A -->|lab| C\n',
      [2, -2],
    ],
    [
      'ends in different columns',
      'flowchart TD\n  X --> B --> C\n  A -->|lab| C\n',
      [-3, 3],
    ],
    ['neighbouring layers', 'flowchart TD\n  A -->|lab| C\n', [2, -2]],
    ['a node on the run', LEFT, [2, -2]],
    ['a column left of the grid', LEFT, [-3, 3]],
  ] as const)('%s: not a bump', (_, src, rows) => {
    expect(forced(src, [...rows])).toEqual(forced(src, undefined))
  })

  it.each([
    [
      'out of a frame',
      'S',
      'C',
      'subgraph S\n    A\n  end\n  A --> B --> C\n  S',
    ],
    [
      'into a frame',
      'A',
      'S',
      'subgraph S\n    C\n  end\n  A --> B --> C\n  A',
    ],
  ])('an edge %s is not a bump', (_, from, to, body) => {
    const src = `flowchart TD\n  ${body} -->|lab| ${to}\n`
    expect(forced(src, [2, -2], from, to)).toEqual(
      forced(src, undefined, from, to),
    )
  })

  // mermaid@12.3.0 takes the run outside the frame around `B`; the grid's frame
  // is as wide as its title, so the stroke keeps its place.
  it('a frame beside the run keeps the stroke straight', () => {
    const src =
      'flowchart TD\n  subgraph one\n    B\n  end\n  A --> B --> C\n  A -->|lab| C\n'
    expect(forced(src, [2, -2])).toEqual(forced(src, undefined))
  })

  it('inside a frame that holds both ends the edge bumps', () => {
    const src =
      'flowchart TD\n  subgraph one\n    A --> B --> C\n    A -->|lab| C\n  end\n'
    expect(forced(src, [-2, 2])).not.toEqual(forced(src, undefined))
  })

  // A same-pair group is spread over lanes of its own: one of the three bumping
  // wrote over another's label.
  it('a group between the same ends keeps its lanes and every label', () => {
    const out = draw(
      `flowchart TD
  n0["2v13d69"]
  n1{"1E3WZ2F"}
  n2("G3mtoBcY")
  n3(["vb750"])
  n4("984Jp")
  n4 -.->|dI33Jj9J| n0
  n3 -->|3Nv5i720| n0
  n4 ---|ccN50| n4
  n3 ---|C| n0
  n4 ==> n2
  n3 -.->|kaqBKy3| n0
`,
      true,
    ).join('\n')
    for (const label of ['dI33Jj9J', '3Nv5i720', 'ccN50', 'C', 'kaqBKy3']) {
      expect(out).toContain(label)
    }
  })

  // Only `rows` of the other edge's first step matter to the guard.
  it.each([
    ['from the same source', 'B', 3, false],
    ['into the same target', 'B>C', 3, false],
    ['on the other side', 'B', -3, true],
    ['on the same column', 'B', 2, true],
  ])(
    'another edge %s that steps %s by %i rows: bumps %s',
    (_, other, n, ok) => {
      const [from, to] = other === 'B' ? ['A', 'B'] : ['B', 'C']
      registerAsciiLayout({
        graph: (g) => {
          const h = asciiLayoutProvider.graph!(g)!
          return {
            ...h,
            edges: h.edges.map((e) =>
              e.from === from && e.to === to
                ? { ...e, steps: [{ at: 0.5, rows: n }] }
                : e,
            ),
          }
        },
      })
      try {
        const rows = render(chain('TD'))
        expect(rows.includes('   ┌───┘ └┐')).toBe(ok)
      } finally {
        registerAsciiLayout(undefined)
      }
    },
  )
})

describe('snapshots: both renderers (#3362, vertical)', () => {
  for (const [name, src] of [
    ['chain TD', chain('TD')],
    ['chain BT', chain('BT')],
    ['long label TD', chain('TD', 'a longer label')],
    ['left TD', LEFT],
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

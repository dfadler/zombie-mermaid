/**
 * #3360 (provider, horizontal flows): the label of an edge that spans layers
 * sits over the middle layer when that layer has a node (#3317). When
 * mermaid@12.3.0 lays the label out in a layer that holds only edge labels, a
 * gap between two node layers, it stayed centred on its run.
 *
 * `A -->|x| B --> C` plus `A -->|lab| C`: mermaid has `lab` at x 211, the x of
 * `x` (211), between `A` (84) and `B` (338). `A --> B -->|y| C --> D --> E`
 * plus `A -->|lab| E`: `lab` at x 403, the x of `y` (403), between `B` and `C`
 * (headless, `scripts/lib/real-mermaid.ts`).
 *
 * The provider names a node of the layer before the gap
 * (`AsciiEdgeHint.labelAfter`) and the label line is the gap's column with its
 * two neighbours. Without a provider there is no hint and nothing changes. SVG
 * has no analogue (its label positions are ELK's own); its snapshots pin the
 * pair.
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

/** Renders with the bundled provider's hints, each edge's hint passed through `map`. */
const drawWith = (
  src: string,
  map: (h: AsciiEdgeHint) => AsciiEdgeHint,
): string[] => {
  registerAsciiLayout({
    graph: (g) => {
      const h = asciiLayoutProvider.graph!(g)!
      return { ...h, edges: h.edges.map(map) }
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

const hintsOf = (src: string): AsciiEdgeHint[] =>
  asciiLayoutProvider.graph!(parseMermaid(src))!.edges

/** The centre column of `text` on its row, doubled. */
const centre2 = (rows: string[], text: string): number => {
  const row = rows.find((r) => r.includes(text))!
  return 2 * row.indexOf(text) + text.length - 1
}

const end = (dir: string): string =>
  `flowchart ${dir}\n  A -->|x| B --> C\n  A -->|lab| C\n`
const mid = (dir: string): string =>
  `flowchart ${dir}\n  A --> B -->|y| C --> D --> E\n  A -->|lab| E\n`

describe('a label mermaid lays out in a gap between node layers sits in that gap (#3360)', () => {
  it('LR: the run ends in the gap, `lab` is past its corner, between `A` and `B`', () => {
    expect(draw(end('LR'), true)).toEqual([
      '┌───┐            ┌───┐     ┌───┐',
      '│   ├─────x─────►│   ├────►│   │',
      '│ A │            │ B │     │ C │',
      '│   ├──────┐     │   │   ┌►│   │',
      '└───┘      │     └───┘   │ └───┘',
      '           │             │',
      '           └─lab─────────┘',
    ])
  })

  it('RL: the mirror', () => {
    expect(draw(end('RL'), true)).toEqual([
      '┌───┐     ┌───┐            ┌───┐',
      '│   │◄────┤   │◄─────x─────┤   │',
      '│ C │     │ B │            │ A │',
      '│   │◄┐   │   │     ┌──────┤   │',
      '└───┘ │   └───┘     │      └───┘',
      '      │             │',
      '      └─────────lab─┘',
    ])
  })

  for (const dir of ['LR', 'RL']) {
    it(`${dir}: a run that passes the gap whole has \`lab\` centred on it, under \`y\``, () => {
      const rows = draw(mid(dir), true)
      expect(
        Math.abs(centre2(rows, 'lab') - centre2(rows, 'y')),
      ).toBeLessThanOrEqual(2)
      expect(rows.find((r) => r.includes('lab'))).toContain('─lab─')
    })
  }

  it('an even label keeps a stroke cell between the corner and its text', () => {
    const rows = draw(
      'flowchart LR\n  A -->|x| B --> C\n  A -->|labs| C\n',
      true,
    )
    expect(rows.find((r) => r.includes('labs'))).toContain('└─labs─')
  })

  it('a longer label widens the gap it sits in', () => {
    const src =
      'flowchart LR\n  A --> B -->|y| C --> D\n  A -->|a longer label| D\n'
    const rows = draw(src, true)
    expect(
      Math.abs(centre2(rows, 'a longer label') - centre2(rows, 'y')),
    ).toBeLessThanOrEqual(2)
    // The text is between `B` and `C`, a stroke cell each side.
    expect(rows.find((r) => r.includes('a longer label'))).toContain(
      '─a longer label─',
    )
    const top = rows[0]!
    const [b, c] = [
      top.indexOf('┐', top.indexOf('┐') + 1),
      top.lastIndexOf('┌', top.lastIndexOf('┌') - 1),
    ]
    const at = rows
      .find((r) => r.includes('a longer label'))!
      .indexOf('a longer label')
    expect(at).toBeGreaterThan(b)
    expect(at + 'a longer label'.length).toBeLessThanOrEqual(c)
  })

  // The run of `MKB08Y` is crossed by `WA7 --- Y`'s vertical inside the gap's
  // stretch: the label stays where it was, clear of the crossing.
  it('a stretch another edge crosses is left alone', () => {
    const src = `flowchart LR
  n0(["Y"])
  n1(["WA7"])
  n2["ref"]
  n1 ==>|O6| n0
  n2 -.->|MKB08Y| n0
  n0 --> n1
  n2 -.->|1vn| n2
  n0 ---|9B56kR8| n1
  n1 --- n2
  n1 --- n2
  n0 ==>|IJaKv8| n2
`
    const hint = hintsOf(src).find((h) => h.from === 'n2' && h.to === 'n0')!
    expect(hint.labelAfter).toBe('n0')
    expect(draw(src, true)).toEqual(
      drawWith(src, ({ labelAfter: _, ...h }) =>
        h.to === 'n0' && h.from === 'n2'
          ? h
          : { ...h, ...(_ && { labelAfter: _ }) },
      ),
    )
  })

  it('an id that names no node, and a node whose gap the run does not pass, are ignored', () => {
    const none = drawWith(end('LR'), ({ labelAfter: _, ...h }) => h)
    const forced = (id: string) => (h: AsciiEdgeHint) =>
      h.labelAfter ? { ...h, labelAfter: id } : h
    expect(drawWith(end('LR'), forced('nope'))).toEqual(none)
    expect(drawWith(end('LR'), forced('C'))).toEqual(none)
    expect(none).not.toEqual(draw(end('LR'), true))
  })

  // mermaid@12.3.0 has `いいえ` at x 507, just outside the frame's wall (476).
  // The column past `ログイン` holds that wall, so the label keeps its place.
  it("a gap after a node in a frame holds the frame's wall: the label is not moved onto it", () => {
    const src = `flowchart LR
  subgraph 前端
    A[用户] -->|请求| B[ログイン]
  end
  B -->|확인| C{결정}
  C -->|はい| D[完了]
  C -->|いいえ| A
`
    expect(
      hintsOf(src).find((h) => h.from === 'C' && h.to === 'A')!.labelAfter,
    ).toBe('B')
    const rows = draw(src, true)
    expect(rows.at(-1)).toMatch(/^└─+┴─+┴─+┘$/)
    expect(rows.join('\n').split('いいえ')).toHaveLength(2)
  })

  it('without a provider nothing moves', () => {
    const rows = draw(end('LR'), false)
    expect(rows.at(-1)).toBe('  └────────lab────────┘')
  })
})

describe('`labelAfter`: the node before the gap that holds the label (#3360)', () => {
  const of = (src: string, from: string, to: string): AsciiEdgeHint =>
    hintsOf(src).find((e) => e.from === from && e.to === to)!

  it('names the nearest node on the source side, in LR and in RL', () => {
    for (const dir of ['LR', 'RL']) {
      expect(of(end(dir), 'A', 'C').labelAfter).toBe('A')
      expect(of(end(dir), 'A', 'C')).not.toHaveProperty('labelOver')
      expect(of(mid(dir), 'A', 'E').labelAfter).toBe('B')
    }
  })

  it('is absent between neighbouring layers, over a node, without a label and in a vertical flow', () => {
    expect(of(end('LR'), 'A', 'B')).not.toHaveProperty('labelAfter')
    expect(of(end('LR'), 'B', 'C')).not.toHaveProperty('labelAfter')
    const over = of('flowchart LR\n  A --> B --> C\n  A -->|lab| C\n', 'A', 'C')
    expect(over.labelOver).toBe('B')
    expect(over).not.toHaveProperty('labelAfter')
    expect(of(end('TD'), 'A', 'C')).not.toHaveProperty('labelAfter')
  })
})

describe('snapshots: both renderers (#3360)', () => {
  for (const [name, src] of [
    ['end LR', end('LR')],
    ['end RL', end('RL')],
    ['mid LR', mid('LR')],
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

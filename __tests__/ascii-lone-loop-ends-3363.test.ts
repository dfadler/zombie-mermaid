/**
 * #3363: a lone self-loop's hook ends on its node's face, not on the box's
 * corner (`└──└───┘`).
 *
 * mermaid@12.3.0 (`scripts/lib/real-mermaid.ts`), `n0 ---|VES| n0`:
 * TD `[62,32] [42,32] [42,40] [62,40]` on a node 48 high centred at y 36, so
 * both ends are on the left face, either side of its centre; LR
 * `[67,60] [67,40] [109,40] [109,60]` on a node centred at x 88, both ends on
 * the top face either side of its centre. A circle and a stadium are the same
 * (circle TD y 35 and 46 about 41, LR x 35 and 46 about 41).
 *
 * The label of a hook beside a node to its left: `x6ZE`, `wgkgC4h`,
 * `n1 -->|hDTT8| n1` has `x6ZE`'s right edge at x 164, the label centred at
 * x 223, the leg at x 254 and the node's edge at x 274: label clear of the
 * neighbour, the leg 20 px (two cells) from its node. The label was drawn over
 * the neighbour's box, and the leg stood at the centre of its gutter column.
 *
 * A graph of one edge skipped port placement, so the hook kept its grid cells:
 * the node's middle row and its border row. The loop now gets its ends placed
 * like a loop beside a second edge already did. Without a provider a self-loop
 * is not a hook (#3364), and that drawing does not change here. SVG has no
 * analogue: it draws ELK's own points.
 * Not checked on GitHub / mermaid.live.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints = true): string[] => {
  registerAsciiLayout(hints ? asciiLayoutProvider : undefined)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const loop = (dir: string, node = 'n0["a"]', op = '---|VES|'): string =>
  `flowchart ${dir}\n  ${node}\n  n0 ${op} n0\n`

describe('a lone self-loop ends on its node’s face (#3363)', () => {
  it.each(['TD', 'BT'])(
    '%s: both legs on the left face, either side of the label row',
    (dir) => {
      expect(draw(loop(dir))).toEqual([
        '       ┌───┐',
        '    ┌──┤   │',
        'VES │  │ a │',
        '    └──┤   │',
        '       └───┘',
      ])
    },
  )

  it.each(['LR', 'RL'])(
    '%s: both legs on the top face, either side of its centre',
    (dir) => {
      expect(draw(loop(dir))).toEqual([
        '',
        ' ┌VES┐',
        ' │   │',
        '┌┴───┴┐',
        '│     │',
        '│  a  │',
        '│     │',
        '└─────┘',
      ])
    },
  )

  it('TD, with an arrowhead: the head is on the lower face cell', () => {
    expect(draw(loop('TD', 'n0["a"]', '-->'))).toEqual([
      '   ┌───┐',
      ' ┌─┤   │',
      ' │ │ a │',
      ' └►│   │',
      '   └───┘',
    ])
  })

  it.each([
    ['a stadium', 'n0(["stad"])'],
    ['a circle', 'n0(("c"))'],
  ])('%s: no leg on the shape’s bottom or top-right corner', (_n, node) => {
    const td = draw(loop('TD', node, '-->'))
    // The two legs are on the rows either side of the middle one.
    const mid = td.findIndex((r) => /stad|c /.test(r))
    expect(td[mid - 1]).toMatch(/^ ┌─/)
    expect(td[mid + 1]).toMatch(/^ └─*►/)
    const lr = draw(loop('LR', node, '-->'))
    // The legs stand the same distance from the shape's centre column.
    const legs = lr.find((r) => r.includes('▼'))!
    const text = lr.findIndex((r) => /stad|c /.test(r))
    const centre = (lr[text]!.search(/\S/) + lr[text]!.length - 1) / 2
    expect((legs.indexOf('│') + legs.indexOf('▼')) / 2).toBe(centre)
  })

  it.each(['TD', 'BT'])(
    '%s: beside a node to its left, the label is clear of it and the leg two cells from its own node',
    (dir) => {
      const rows = draw(
        `flowchart ${dir}\n  n0["x6ZE"]\n  n1["wgkgC4h"]\n  n1 -->|hDTT8| n1\n`,
      )
      expect(rows[2]).toBe('│ x6ZE │ hDTT8 │  │ wgkgC4h │')
      // Both boxes whole: the label row is the only one that holds the label.
      expect(rows[0]).toBe('┌──────┐          ┌─────────┐')
      expect(rows[4]).toBe('└──────┘          └─────────┘')
      expect(rows[1]).toMatch(/^│ {6}│ {7}[┌└]─[─►][┤│] {9}│$/)
      expect(rows[3]).toMatch(/^│ {6}│ {7}[┌└]─[─►][┤│] {9}│$/)
    },
  )

  it.each([
    ['a', 'x'],
    ['abcdefgh', 'longer label'],
    ['mid', 'even'],
  ])(
    'TD, node `%s`, label `%s`: one blank cell each side of the label, a two-cell run',
    (name, label) => {
      const row = draw(
        `flowchart TD\n  n0["left"]\n  n1["${name}"]\n  n1 ---|${label}| n1\n`,
      )[2]!
      expect(row).toContain(`│ left │ ${label} │  │ ${name} `)
    },
  )

  it('TD: an unlabelled hook under a labelled one shares its wide gutter and still stands two cells from its node', () => {
    // mermaid@12.3.0: both legs at x 292, 20 px from their nodes' edge (x 312).
    expect(
      draw(
        'flowchart TD\n  x["left"]\n  c -->|a long label| c\n  c --> e\n  e --> e\n',
      ),
    ).toEqual([
      '┌──────┐                 ┌───┐',
      '│      │              ┌──┤   │',
      '│ left │ a long label │  │ c │',
      '│      │              └─►│   │',
      '└──────┘                 └─┬─┘',
      '                           │',
      '                           │',
      '                           │',
      '                           │',
      '                           ▼',
      '                         ┌───┐',
      '                      ┌──┤   │',
      '                      │  │ e │',
      '                      └─►│   │',
      '                         └───┘',
    ])
  })

  // Not fixed here: a multi-line label is still drawn on the hook itself.
  it('a multi-line label keeps both lines and leaves the neighbour whole', () => {
    const rows = draw(
      'flowchart TD\n  n0["left"]\n  n1["a"]\n  n1 ---|"one<br/>two"| n1\n',
    )
    expect(rows.some((r) => r.includes('one'))).toBe(true)
    expect(rows.some((r) => r.includes('two'))).toBe(true)
    expect(rows.find((r) => r.includes('left'))).toMatch(/^│ left │/)
  })

  it('without a provider the loop keeps the grid’s own shape (#3364)', () => {
    expect(draw(loop('TD'), false)).toEqual([
      '┌───┐',
      '│   │',
      '│ a ├───┐',
      '│   │   │',
      '└─┬─┘   │',
      '  │     │',
      '  └─VES─┘',
    ])
  })

  it.each(['TD', 'LR', 'RL', 'BT'])(
    '%s: snapshots SVG and ASCII (grid and ELK hints)',
    (dir) => {
      const src = loop(dir)
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(draw(src, false).join('\n')).toMatchSnapshot('ascii-grid')
      expect(draw(src, true).join('\n')).toMatchSnapshot('ascii-hints')
    },
  )
})

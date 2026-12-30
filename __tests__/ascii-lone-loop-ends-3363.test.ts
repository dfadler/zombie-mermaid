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

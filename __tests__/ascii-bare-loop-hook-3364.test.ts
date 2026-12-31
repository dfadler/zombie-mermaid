/**
 * #3364: without a layout provider (the bare `@zombie-mermaid/ascii-renderer`
 * package) a self-loop left the right face and came back into the bottom one,
 * and duplicate loops shared that one stroke. mermaid@12.3.0
 * (`scripts/lib/real-mermaid.ts`) draws a hook out of one face and back into
 * it, one per loop edge:
 *
 * - TD `n0 ---|VES| n0`: `[62,32] [42,32] [42,40] [62,40]`, left face; BT the
 *   same with the ends swapped.
 * - LR: `[67,60] [67,40] [109,40] [109,60]`, top face; RL the same, swapped.
 * - TD, three loops on `b` beside `left`: legs at x 244, 224 and 204, each hook
 *   round the last, none reaching `left` (its edge is at x 164).
 * - LR `a --> b`, `a --> c`, three loops on `c`: hooks over `c`'s top face.
 *
 * The grid now routes the loop as that hook, the same code the provider path
 * uses. Where the grid has stood another node in the grid line beside that
 * face (a node centred between two neighbours is half a node off their rows)
 * there is no room for a hook and the loop keeps the grid's own route.
 * Not checked on GitHub / mermaid.live.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints = false): string[] => {
  registerAsciiLayout(hints ? asciiLayoutProvider : undefined)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const LONE = (dir: string): string =>
  `flowchart ${dir}\n  n0["a"]\n  n0 ---|VES| n0\n`
const NEST_TD = 'flowchart TD\n  x["left"]\n  b --> b\n  b --> b\n  b --> b\n'
const NEST_LR =
  'flowchart LR\n  a --> b\n  a --> c\n  c --> c\n  c --> c\n  c -->|lab| c\n'
const LABELLED_NEST =
  'flowchart TD\n  n0["n8g8S"]\n  n3("xtGu0S")\n  n3 ---|6LA| n3\n  n3 -->|e| n3\n'
const NO_ROOM_TD = 'flowchart TD\n  x --> n0["a"]\n  y --> n0\n  n0 --> n0\n'
const NO_ROOM_LR =
  'flowchart LR\n  n1 --> n0\n  n2 --> n0\n  n0 --> n0\n  n0 --> n0\n'

describe('bare package: a self-loop is mermaid’s hook (#3364)', () => {
  it.each(['TD', 'BT'])('%s: a hook on the left face', (dir) => {
    expect(draw(LONE(dir))).toEqual([
      '       ┌───┐',
      '    ┌──┤   │',
      'VES │  │ a │',
      '    └──┤   │',
      '       └───┘',
    ])
  })

  it.each(['LR', 'RL'])('%s: a hook on the top face', (dir) => {
    // #3365: the label is on the row over the run.
    expect(draw(LONE(dir))).toEqual([
      '  VES',
      ' ┌───┐',
      ' │   │',
      '┌┴───┴┐',
      '│     │',
      '│  a  │',
      '│     │',
      '└─────┘',
    ])
  })

  it('LR and RL: the arrowhead is on the leg mermaid ends on', () => {
    const lr = draw('flowchart LR\n  A --> A\n')
    const rl = draw('flowchart RL\n  A --> A\n')
    expect(lr.slice(1, 3)).toEqual([' ┌─┐', ' │ ▼'])
    expect(rl.slice(1, 3)).toEqual([' ┌─┐', ' ▼ │'])
  })

  it('TD: three loops beside a node nest in the gap, clear of that node', () => {
    expect(draw(NEST_TD)).toEqual([
      '┌──────┐         ┌───┐',
      '│      │   ┌─────┤   │',
      '│      │   │     │   │',
      '│      │   │ ┌───┤   │',
      '│      │   │ │   │   │',
      '│      │   │ │ ┌─┤   │',
      '│ left │   │ │ │ │ b │',
      '│      │   │ │ └►│   │',
      '│      │   │ │   │   │',
      '│      │   │ └──►│   │',
      '│      │   │     │   │',
      '│      │   └────►│   │',
      '└──────┘         └───┘',
    ])
  })

  it('TD: labelled nested hooks keep their labels clear of the node to the left', () => {
    const rows = draw(LABELLED_NEST)
    expect(rows[4]).toBe('│ n8g8S │      e    6LA  │ xtGu0S │')
    expect(rows[0]).toBe('┌───────┐                ╭────────╮')
    // The same with a provider, where the hooks used to run through `n8g8S`.
    expect(draw(LABELLED_NEST, true)).toEqual(rows)
  })

  it('with a provider, nested hooks beside a node with edges of its own stay out of its box', () => {
    // mermaid@12.3.0: the outer leg is at x 217, `n8g8S` ends at x 164.
    const rows = draw(
      'flowchart TD\n  n0["n8g8S"]\n  n1["s3"]\n  n3("xtGu0S")\n  n0 ---|a1cy| n1\n  n3 ---|6LA| n3\n  n3 -->|e| n3\n  n3 ==>|6A6A| n1\n',
      true,
    )
    expect(rows.slice(0, 9)).toEqual([
      '┌───────┐                ╭────────╮',
      '│       │      ┌─────────┤        │',
      '│       │      │         │        │',
      '│       │      │     ┌───┤        │',
      '│ n8g8S │      e    6LA  │ xtGu0S │',
      '│       │      │     └───┤        │',
      '│       │      │         │        │',
      '│       │      └────────►│        │',
      '└───┬───┘                ╰────┬───╯',
    ])
  })

  it('LR: three loops over a node in a lower row get a row each', () => {
    const rows = draw(NEST_LR)
    const top = rows.findIndex((r) => r.includes('lab'))
    const at = rows[top]!.indexOf('┌')
    expect(rows.slice(top, top + 7).map((r) => r.slice(at - 1))).toEqual([
      ' ┌───lab───┐',
      ' │         │',
      ' │ ┌─────┐ │',
      ' │ │     │ │',
      ' │ │ ┌─┐ │ │',
      ' │ │ │ ▼ ▼ ▼',
      '┌┴─┴─┴──────┐',
    ])
  })

  it('TD: a node with another node’s column beside its left face keeps the grid’s loop', () => {
    const rows = draw(NO_ROOM_TD)
    expect(rows.slice(-7, -4)).toEqual([
      '    ┌───┐',
      '    │   │',
      '    │ a │◄┐',
    ])
    expect(rows.some((r) => /[┌└]─+[┤►]/.test(r))).toBe(false)
  })

  it('LR: a node with another node’s row above it keeps the grid’s loop, whole', () => {
    const rows = draw(NO_ROOM_LR)
    // No stroke is cut off at the top of the canvas.
    expect(rows[0]).not.toMatch(/[│┆┃]/)
    expect(rows.slice(4, 11)).toEqual([
      '└────┘   │ ┌────┐',
      '         └►│    │',
      '           │ n0 ├─┐',
      '         ┌►│    │ │',
      '┌────┐   │ └────┘ │',
      '│    │   │    ▲   │',
      '│ n2 ├───┘    └───┘',
    ])
  })

  it.each([
    ['lone TD', LONE('TD')],
    ['lone LR', LONE('LR')],
    ['lone RL', LONE('RL')],
    ['lone BT', LONE('BT')],
    ['nest TD', NEST_TD],
    ['nest LR', NEST_LR],
    ['labelled nest TD', LABELLED_NEST],
    ['no room TD', NO_ROOM_TD],
    ['no room LR', NO_ROOM_LR],
  ])('%s: snapshots SVG and ASCII (grid and ELK hints)', (_n, src) => {
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
    expect(draw(src, false).join('\n')).toMatchSnapshot('ascii-grid')
    expect(draw(src, true).join('\n')).toMatchSnapshot('ascii-hints')
  })
})

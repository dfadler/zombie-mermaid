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
 * uses, also where another node's box includes the grid line beside that face
 * (a node centred between two neighbours is half a node off their rows). The
 * loop keeps the grid's own route only where an edge has no way but through the
 * hook's cells, labelled nested hooks would widen that other box, or a
 * decision would be widened round an arrowhead on its side.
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

const CROSSED =
  'flowchart TD\n  n0 ==> n1\n  n3 -.-> n1\n  n3 ==>|9Y83| n3\n  n1 --> n1\n'
const THROUGH =
  'flowchart TD\n  n0("L2Td5ZA")\n  n1{"5"}\n  n2{"46IME3J"}\n  n0 -->|VkE3Q9| n1\n  n2 ==>|7uo| n1\n  n2 -->|F9Eu| n2\n  n1 --> n1\n  n0 -.-> n1\n  n0 -->|S19| n1\n  n2 ==>|nQ334z79| n2\n  n0 -.->|Owl2C5sh| n1\n'
const WIDENS =
  'flowchart TD\n  n0 --> n2\n  n1 --> n2\n  n1 -->|M752U0k3| n1\n  n1 -->|S96DCl| n1\n'

const ROUND =
  'flowchart TD\n  n0["u2T"]\n  n1("OR4")\n  n2{"qUO4W57Z"}\n  n3["ny5Om0g9"]\n  n4(["jYc25"])\n  n0 -->|gAQ80| n4\n  n3 -.-> n4\n  n4 --- n4\n'

const BULGE =
  'flowchart TD\n  n0["z"]\n  n1{"c8d"}\n  n2{"3P"}\n  n1 -->|Q992D| n2\n  n2 -.->|lI| n2\n  n0 -->|m6iWfmXd| n2\n'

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

  it('TD: another node’s column beside the face, not in the hook’s rows: a hook', () => {
    expect(draw(NO_ROOM_TD).slice(-5)).toEqual([
      '    ┌───┐',
      '  ┌─┤   │',
      '  │ │ a │',
      '  └►│   │',
      '    └───┘',
    ])
  })

  it('TD: a labelled hook’s text runs out left of the diagram, no box widened', () => {
    // mermaid@12.3.0: `x`, `a` and `y` are all 152 wide.
    const rows = draw(
      'flowchart TD\n  x --> n0["a"]\n  y --> n0\n  n0 ---|VES| n0\n',
    )
    expect(rows[0]).toBe('  ┌───┐   ┌───┐')
    expect(rows.slice(-5)).toEqual([
      '      ┌───┐',
      '    ┌─┤   │',
      'VES │ │ a │',
      '    └─┤   │',
      '      └───┘',
    ])
  })

  it.each(['TD', 'BT'])(
    '%s: nested hooks run out left of the diagram, no box widened',
    (dir) => {
      const src = `flowchart ${dir}\n  x --> n0["a"]\n  y --> n0\n  n0 ---|VES| n0\n  n0 -->|again| n0\n`
      const rows = draw(src)
      expect(rows).toContain('             │ x │   │ y │'.slice(2))
      expect(rows.find((r) => r.includes('VES'))).toBe('again    VES   │ a │')
    },
  )

  it('LR: nested hooks over a node with another node’s row above it', () => {
    const rows = draw(NO_ROOM_LR)
    expect(rows.slice(0, 7)).toEqual([
      '┌────┐      ┌─────┐',
      '│    │      │     │',
      '│ n1 ├───┐  │ ┌─┐ │',
      '│    │   │  │ │ ▼ ▼',
      '└────┘   │ ┌┴─┴────┐',
      '         └►│       │',
      '           │   n0  │',
    ])
  })

  it.each(['TD', 'BT'])(
    '%s: an edge with no way but through the hook’s cells keeps the grid’s loop',
    (dir) => {
      // `n0 --> n1` leaves `n0`'s right face and drops in the column beside
      // `n3`, which `n1`'s box spans; `n1`'s own hook takes its left face.
      const rows = draw(CROSSED.replace('TD', dir))
      const hooks = rows.filter((r) => /[┌└]─[┤►]/.test(r))
      // One hook (`n1`’s): `n3` has none.
      expect(hooks).toHaveLength(1)
      expect(rows.join('\n')).toContain('9Y83')
    },
  )

  it('LR: the same diagram hooks both nodes, with room over each', () => {
    const rows = draw(CROSSED.replace('TD', 'LR'))
    expect(rows.join('\n')).toContain('┌━━━┐')
    expect(rows.join('\n')).toContain('┌─┐')
  })

  it('an edge of the node left no face by its hook: the grid’s loop, not a stroke through the node', () => {
    const rows = draw(THROUGH)
    expect(rows.some((r) => /[┌└]─+[┤►]/.test(r))).toBe(false)
  })

  it('an edge that would take the hook’s face goes round it', () => {
    // mermaid@12.3.0 enters `jYc25` from above, clear of its loop.
    const rows = draw(ROUND)
    expect(rows.slice(-5)).toEqual([
      '       ╭────────╮     ┆',
      '   ┌───(        )     ┆',
      '   │   ( jYc25  )◄┄┄┄┄┘',
      '   └───(        )',
      '       ╰────────╯',
    ])
  })

  it('TD: three unlabelled hooks past the first column keep their legs on the canvas', () => {
    const rows = draw(
      'flowchart TD\n  x --> n0["a"]\n  y --> n0\n  n0 --> n0\n  n0 --> n0\n  n0 --> n0\n',
    )
    expect(rows.slice(-12, -10)).toEqual(['┌─────┤   │', '│     │   │'])
  })

  it('a decision whose hook would push an arrowhead inside its outline keeps the grid’s loop', () => {
    const rows = draw(BULGE)
    expect(rows.join('\n')).not.toMatch(/◄──┘>/)
    expect(rows.slice(-3)).toEqual([
      '             ╲╱     ┆',
      '              ▲     ┆',
      '              └┄lI┄┄┘',
    ])
  })

  it('labelled nested hooks that would widen another node’s box keep the grid’s loop', () => {
    // `n0` stands in `n1`'s rows and `n2`'s box spans the column between: the
    // nest needs 3 + 8 cells a hook there.
    const rows = draw(WIDENS)
    expect(rows.some((r) => /[┌└]─+[┤►]/.test(r))).toBe(false)
    expect(rows.slice(-5, -4)).toEqual(['     ┌────┐'])
  })

  it('a hook in a subgraph, beside another node’s column', () => {
    const rows = draw(
      'flowchart TD\n  subgraph s\n    x --> n0["a"]\n    y --> n0\n    n0 --> n0\n  end\n',
    )
    expect(rows.slice(-7, -2)).toEqual([
      '│     ┌───┐     │',
      '│   ┌─┤   │     │',
      '│   │ │ a │     │',
      '│   └►│   │     │',
      '│     └───┘     │',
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
    ['another node’s column TD', NO_ROOM_TD],
    ['another node’s row LR', NO_ROOM_LR],
    ['crossed TD', CROSSED],
    ['through the node TD', THROUGH],
    ['would widen TD', WIDENS],
    ['round the hook TD', ROUND],
    ['widened decision TD', BULGE],
  ])('%s: snapshots SVG and ASCII (grid and ELK hints)', (_n, src) => {
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
    expect(draw(src, false).join('\n')).toMatchSnapshot('ascii-grid')
    expect(draw(src, true).join('\n')).toMatchSnapshot('ascii-hints')
  })
})

/**
 * #3291, first case (bare package, LR/RL): an unlabelled fan-in into a side
 * face where one edge is straight shared one trunk and one arrowhead.
 *
 * mermaid@12.3.0 (`scripts/lib/real-mermaid.ts`), `graph LR`, `A & B & D --> C`:
 * `A>C (164,36) (184,36) (184,117) (204,117)`, `B>C (164,124) (204,124)`,
 * `D>C (164,212) (184,212) (184,131) (204,131)`: three ends on C's left face,
 * A's above B's above D's. RL mirrors it.
 *
 * The straight edge is now one of the strokes the face grows for and
 * `separateFanIns` spreads. Named gap, not a target limit: the face is five
 * rows (ends two cells apart), where mermaid's three ends are 7 px apart on a
 * 48 px node.
 *
 * Second case, left alone on purpose: a bypass in the group (a same-row source
 * with a node between, `preserve_order_of_definition`) runs under the row
 * (#2043, #2044), so its group keeps one trunk. mermaid ends `B --> A` above
 * `C --> A` there (y 51 and 61), routing it over the row.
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

const FAN = (dir: string): string => `graph ${dir}\nA & B & D --> C`
const BYPASS = 'graph LR\nA\nB\nB --> A\nA --> A\nB --> C\nC --> A'
const BACKLINK = 'graph LR\nA --> B\nB --> C\nA --> C\nB --> D\nD --> C'

describe('a straight edge in an unlabelled side fan-in has a cell of its own (#3291)', () => {
  it('LR: three ends on C’s left face, A above B above D', () => {
    const rows = draw(FAN('LR'))
    const b = rows.findIndex((r) => r.includes('│ B ├────►│ C │'))
    expect(rows.slice(b - 3, b + 4)).toEqual([
      '┌───┐   │ ┌───┐',
      '│   │   └►│   │',
      '│   │     │   │',
      '│ B ├────►│ C │',
      '│   │     │   │',
      '│   │   ┌►│   │',
      '└───┘   │ └───┘',
    ])
    expect(rows.join('\n').match(/►/g)).toHaveLength(3)
  })

  it('RL: the mirror', () => {
    const rows = draw(FAN('RL'))
    const b = rows.findIndex((r) => r.includes('│ C │◄────┤ B │'))
    expect(rows.slice(b - 2, b + 3)).toEqual([
      '│   │◄┘   │   │',
      '│   │     │   │',
      '│ C │◄────┤ B │',
      '│   │     │   │',
      '│   │◄┐   │   │',
    ])
  })

  it('with an edge out of the target: still a cell each', () => {
    const rows = draw('graph LR\nA --> C\nB --> C\nD --> C\nC --> F')
    expect(rows.join('\n').match(/►/g)).toHaveLength(4)
    expect(rows.some((r) => r.includes('│ B ├────►│ C ├────►│ F │'))).toBe(true)
  })

  it('a bypass in the group keeps the one trunk and its under-row route (#2043, #2044)', () => {
    const rows = draw(BYPASS)
    expect(rows.some((r) => r.includes('┬─►│ A'))).toBe(true)
    expect(rows.at(-1)).toMatch(/└─+┘/)
  })

  it('bypasses with a straight edge: no face grows for strokes that are not spread', () => {
    // `A --> C` and `B --> C` run under the row; `D --> C` is straight.
    expect(draw(BACKLINK)).toEqual([
      '┌───┐     ┌───┐     ┌───┐     ┌───┐',
      '│   │     │   │     │   │     │   │',
      '│ A ├────►│ B ├────►│ D ├────►│ C │',
      '│   │     │   │     │   │     │   │',
      '└─┬─┘     └─┬─┘     └───┘     └───┘',
      '  │         │                   ▲',
      '  └─────────┴───────────────────┘',
    ])
  })

  it('a bent source in a nearer column comes in by an elbow that is not spread: the face keeps its size', () => {
    // `C --> D` leaves C's top face one column before D, with no leg in the gap.
    expect(draw('graph LR\nC --> D\nA --> D\nB --> C\nB --> D')).toEqual([
      '┌───┐               ┌───┐',
      '│   │               │   │',
      '│ A ├─┬─────┬──────►│ D │',
      '│   │ │     │       │   │',
      '└───┘ │     │       └───┘',
      '      │     │',
      '      │     │',
      '      │     │',
      '      │     │',
      '┌───┐ │   ┌─┴─┐',
      '│   ├─┘   │   │',
      '│ B ├────►│ C │',
      '│   │     │   │',
      '└───┘     └───┘',
    ])
  })

  it('with a provider the drawing is unchanged (its hints place the ends)', () => {
    const rows = draw(FAN('LR'), true)
    const b = rows.findIndex((r) => r.includes('│ B ├────►│ C │'))
    expect(rows.slice(b - 1, b + 2)).toEqual([
      '│   │  └─►│   │',
      '│ B ├────►│ C │',
      '│   │  ┌─►│   │',
    ])
  })

  it.each([
    ['LR', FAN('LR')],
    ['RL', FAN('RL')],
    ['bypass', BYPASS],
  ])('%s: snapshots SVG and ASCII (grid and ELK hints)', (_n, src) => {
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
    expect(draw(src, false).join('\n')).toMatchSnapshot('ascii-grid')
    expect(draw(src, true).join('\n')).toMatchSnapshot('ascii-hints')
  })
})

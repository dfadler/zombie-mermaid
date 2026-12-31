/**
 * #3346 case 2 (bare package, TD and BT): a self-loop's label filled the leg
 * it is drawn on, against the corner (`└VES─┘`), or over it (`longer one┘`).
 * mermaid@12.3.0 shows line on both sides of an edge label (for this source it
 * draws the loop as a hook on the left face, the label left of it at (25, 36)).
 *
 * The leg runs between two corners and the column widened for the label holds
 * one of them, so only half of that column is the leg's: it now gets twice the
 * label and a cell, which leaves a stroke cell each side. With a layout
 * provider a lone self-loop is a left hook with its label beside it, and that
 * does not change. SVG has no analogue: its label positions are ELK's own.
 *
 * #3364: without a provider the loop is now the same left hook (TD, BT) or top
 * hook (LR, RL), so the label sits beside the hook and no longer on a leg
 * between two corners. The cases below keep #3346's sources and pin that. The
 * leg rule itself still serves a loop the grid has no room to hook (a node
 * with another node's column beside its face).
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints = false): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const loop = (dir: string, label = 'VES'): string =>
  `flowchart ${dir}\n  n0["a"]\n  n0 ---|${label}| n0\n`

describe('a self-loop label keeps clear of its loop’s corners (#3346, #3364)', () => {
  it.each(['TD', 'BT'])(
    '%s: beside the left hook, as with a provider',
    (dir) => {
      const rows = draw(loop(dir))
      expect(rows).toEqual([
        '       ┌───┐',
        '    ┌──┤   │',
        'VES │  │ a │',
        '    └──┤   │',
        '       └───┘',
      ])
      expect(rows).toEqual(draw(loop(dir), true))
    },
  )

  it.each(['abc', 'abcd', 'abcde', 'abcdef'])(
    'TD, label `%s`: a blank cell between the label and the hook’s leg',
    (label) => {
      const row = draw(loop('TD', label)).find((r) => r.includes(label))!
      expect(row).toBe(`${label} │  │ a │`)
    },
  )

  it('a second loop round it: each label on its own leg, as mermaid nests them', () => {
    // mermaid@12.3.0: `one` at x 72 beside the inner leg (x 93), `two` at x 21
    // beside the outer leg (x 43).
    expect(
      draw('flowchart TD\n  n0["a"]\n  n0 ---|one| n0\n  n0 ---|two| n0\n'),
    ).toEqual([
      '              ┌───┐',
      '    ┌─────────┤   │',
      '    │         │   │',
      '    │     ┌───┤   │',
      '   two   one  │ a │',
      '    │     └───┤   │',
      '    │         │   │',
      '    └─────────┤   │',
      '              └───┘',
    ])
  })

  it('an edge beside the loop: both loop labels sit beside their hooks', () => {
    const rows = draw(
      'flowchart TD\n  n0["a"]\n  n1["b"]\n  n0 ---|VES| n0\n  n0 -->|lbl| n1\n  n1 -->|longer one| n1\n',
    )
    expect(rows.find((r) => r.includes('VES'))).toBe('       VES │  │  a  │')
    expect(rows.find((r) => r.includes('longer one'))).toBe(
      'longer one │  │  b  │',
    )
  })

  it.each(['LR', 'RL'])('%s: a hook over the top face', (dir) => {
    const rows = draw(loop(dir))
    // #3365: the label is on the row over the run.
    expect(rows.slice(0, 4)).toEqual(['  VES', ' ┌───┐', ' │   │', '┌┴───┴┐'])
  })

  it('a node with another node’s column beside its face keeps the grid’s loop', () => {
    const rows = draw(
      'flowchart TD\n  x --> n0["a"]\n  y --> n0\n  n0 ---|VES| n0\n',
    )
    expect(rows.slice(-5)).toEqual([
      '    │ a ├─┐',
      '    │   │ │',
      '    └─┬─┘ │',
      '      │   │',
      '      └VES┘',
    ])
  })

  it('with a provider the lone loop stays a left hook, the label beside it', () => {
    const rows = draw(loop('TD'), true)
    // #3363: the label's row is the node's middle row, between the two legs.
    expect(rows.find((r) => r.includes('VES'))).toBe('VES │  │ a │')
  })
})

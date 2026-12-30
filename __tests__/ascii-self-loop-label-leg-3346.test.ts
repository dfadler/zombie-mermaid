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

describe('a self-loop label has a stroke cell each side on its leg (#3346)', () => {
  it('TD: `└─VES─┘`', () => {
    expect(draw(loop('TD'))).toEqual([
      '┌───┐',
      '│   │',
      '│ a ├───┐',
      '│   │   │',
      '└─┬─┘   │',
      '  │     │',
      '  └─VES─┘',
    ])
  })

  it('BT: the mirror, `┌─VES─┐`', () => {
    const rows = draw(loop('BT'))
    expect(rows[0]).toBe('  ┌─VES─┐')
    expect(rows.at(-1)).toBe('└───┘')
  })

  // Shorter and longer labels ride the loop's vertical leg, not this one.
  it.each(['abc', 'abcd', 'abcde', 'abcdef'])(
    'TD, label `%s`: both corners drawn, a stroke cell each side',
    (label) => {
      const row = draw(loop('TD', label)).find((r) => r.includes(label))!
      expect(row).toContain(`─${label}─`)
      expect(row.trim()).toMatch(/^└[^└┘]+┘$/)
    },
  )

  it('a second loop beside it keeps its own label; the leg is still whole', () => {
    const rows = draw(
      'flowchart TD\n  n0["a"]\n  n0 ---|one| n0\n  n0 ---|two| n0\n',
    )
    expect(rows.find((r) => r.includes('one'))).toBe('  └─one─┘')
    expect(rows.filter((r) => r.includes('two'))).toHaveLength(1)
  })

  it('an edge beside the loop: the loop label keeps a stroke cell each side', () => {
    const rows = draw(
      'flowchart TD\n  n0["a"]\n  n1["b"]\n  n0 ---|VES| n0\n  n0 -->|lbl| n1\n  n1 -->|longer one| n1\n',
    )
    expect(rows.find((r) => r.includes('VES'))).toMatch(/└─+VES─+┘/)
    expect(rows.find((r) => r.includes('longer one'))).toMatch(
      /└─+longer one─+┘/,
    )
  })

  it('a horizontal flow is not touched', () => {
    expect(draw(loop('LR')).find((r) => r.includes('VES'))).toBe('  └─VES┘')
  })

  it('with a provider the lone loop stays a left hook, the label beside it', () => {
    const rows = draw(loop('TD'), true)
    // #3363: the label's row is the node's middle row, between the two legs.
    expect(rows.find((r) => r.includes('VES'))).toBe('VES │  │ a │')
  })
})

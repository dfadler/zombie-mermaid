/**
 * #3277: two labelled edges between the same two nodes were drawn on one
 * stroke in the bare package. The cause was placement, not port spreading: a
 * component with no true root was seeded from its first-declared node, here
 * `n0`, which is downstream of the `n1 <-> n2` cycle. It took a row of its
 * own, `n2 --> n0` then entered the face the `n0 --> n3` pair leaves by, and
 * the pair could not spread. mermaid@12.3.0 ranks the cycle first and puts all
 * four nodes on one row (LR: every node at y 47), the pair on two paths.
 *
 * The seed is now a node of a cycle nothing else feeds. Both with and without
 * a layout provider (the provider places by ELK and already drew two paths).
 * SVG has no analogue: its layout never used this seed.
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

const issue = (dir: string): string => `flowchart ${dir}
  n0(["dsgu"])
  n1["u"]
  n2["c"]
  n3["O77AB6t"]
  n2 --> n1
  n2 --> n0
  n0 -->|0aAaAA0A| n3
  n1 --> n2
  n0 -->|A0AAaaAA| n3
  n2 --> n0
`

/** Index of the row holding `text`. */
const rowOf = (rows: string[], text: string): number => {
  const i = rows.findIndex((r) => r.includes(text))
  if (i < 0) throw new Error(`no row with ${text}`)
  return i
}

describe('a labelled same-pair group downstream of a cycle draws two strokes (#3277)', () => {
  for (const hints of [false, true]) {
    const mode = hints ? 'with' : 'without'
    it(`LR ${mode} a layout provider: one row, a stroke and an arrowhead per label`, () => {
      const rows = draw(issue('LR'), hints)
      // mermaid@12.3.0 puts all four nodes on one row.
      const row = rowOf(rows, ' u ')
      for (const t of [' c ', 'dsgu', 'O77AB6t'])
        expect(rowOf(rows, t)).toBe(row)
      // Each label rides its own stroke into its own cell of n3's left face.
      const a = rowOf(rows, '─0aAaAA0A─►│')
      const b = rowOf(rows, '─A0AAaaAA─►│')
      expect(a).not.toBe(b)
    })

    it(`RL ${mode} a layout provider: the mirror image`, () => {
      const rows = draw(issue('RL'), hints)
      const row = rowOf(rows, ' u ')
      for (const t of [' c ', 'dsgu', 'O77AB6t'])
        expect(rowOf(rows, t)).toBe(row)
      expect(rowOf(rows, '│◄─0aAaAA0A─')).not.toBe(rowOf(rows, '│◄─A0AAaaAA─'))
    })
  }
})

describe('which node seeds a component with no root (#3277)', () => {
  it('a node fed by the cycle sits after it, on its row', () => {
    const rows = draw(
      'flowchart LR\n  n0\n  n1\n  n2\n  n2 --> n1\n  n1 --> n2\n  n2 --> n0',
    )
    const row = rows[rowOf(rows, 'n0')]!
    expect(row).toContain('n1')
    expect(row).toContain('n2')
    // The cycle first (its first-declared node leading), then the node it feeds.
    expect(row.indexOf('n1')).toBeLessThan(row.indexOf('n2'))
    expect(row.indexOf('n2')).toBeLessThan(row.indexOf('n0'))
  })

  it('a plain cycle still starts at its first-declared node', () => {
    const rows = draw('flowchart LR\n  A --> B\n  B --> C\n  C --> A')
    const row = rows[rowOf(rows, ' A ')]!
    expect(row.indexOf(' A ')).toBeLessThan(row.indexOf(' B '))
    expect(row.indexOf(' B ')).toBeLessThan(row.indexOf(' C '))
  })

  it('every rootless component is seeded, a chain of cycles from its head', () => {
    // Y's cycle is fed by X's, so X's cycle leads; P/Q is a second component.
    const rows = draw(
      'flowchart LR\n  Y1 --> Y2\n  Y2 --> Y1\n  X1 --> X2\n  X2 --> X1\n  X2 --> Y1\n  P --> Q\n  Q --> P',
    )
    const text = rows.join('\n')
    for (const t of ['Y1', 'Y2', 'X1', 'X2', ' P ', ' Q '])
      expect(text).toContain(t)
    const row = rows[rowOf(rows, 'X1')]!
    expect(row.indexOf('X1')).toBeLessThan(row.indexOf('X2'))
    expect(row.indexOf('X2')).toBeLessThan(row.indexOf('Y1'))
  })
})

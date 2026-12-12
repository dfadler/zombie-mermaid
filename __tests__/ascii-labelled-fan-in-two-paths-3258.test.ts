/**
 * #3258: two labelled edges into one node are two separate strokes, each with its
 * own label and its own arrowhead cell on the target's face, as mermaid@12.3.0
 * draws them (LR/RL: ends at y 77 and 86 on the face; TD/BT: x 162 and 206).
 * Both with and without a layout provider. (SVG has no analogue:
 * this is the grid's own port spreading.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string =>
  `flowchart ${dir}\n  a["G3"]\n  b("m4SXPsU")\n  c["4"]\n  a -->|A0AA| c\n  b -->|aaA0A| c\n`

const draw = (dir: string, hints: boolean): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source(dir), { colorMode: 'none' }).split('\n')
  } finally {
    registerAsciiLayout(undefined)
  }
}

const check = (d: string, hints: boolean): void => {
  const rows = draw(d, hints)
  const heads: Array<[number, number]> = []
  rows.forEach((l, y) =>
    [...l].forEach((ch, x) => {
      if ('►◄▲▼'.includes(ch)) heads.push([y, x])
    }),
  )
  expect(heads).toHaveLength(2)
  // Along the face (rows for LR/RL, columns for TD/BT) the two ends differ.
  const along = d === 'LR' || d === 'RL' ? 0 : 1
  expect(heads[0]![along]).not.toBe(heads[1]![along])
  const text = rows.join('\n')
  expect(text.match(/A0AA/g)).toHaveLength(1)
  expect(text.match(/aaA0A/g)).toHaveLength(1)
}

describe.each([false, true])('labelled fan-in, hints %s', (hints) => {
  it.each(['LR', 'RL', 'TD', 'BT'])(
    '%s: two arrowheads in distinct cells, both labels once',
    (d) => check(d, hints),
  )
})

// Property seed 96: moving the first edge's drop beside its target would run its
// lane through two other nodes and overwrite their text, so that group stays merged.
describe('labelled fan-in whose lane would cross a node', () => {
  it('keeps every node text and label', () => {
    const out = renderMermaidASCII(
      'flowchart LR\n  n0("wB")\n  n1(["O2"])\n  n2("9vD")\n  n3["43XTO"]\n  n4("7S")\n  n1 --> n2\n  n1 -->|A| n0\n  n2 --> n4\n  n4 -->|v| n0',
      { colorMode: 'none' },
    )
    for (const t of ['9vD', '7S', 'wB', 'O2', '43XTO']) expect(out).toContain(t)
    expect(out).toMatch(/│\s+A\s/)
    expect(out).toMatch(/\sv\s/)
  })
})

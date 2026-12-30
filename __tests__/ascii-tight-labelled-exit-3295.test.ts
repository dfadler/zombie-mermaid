/**
 * #3295: a labelled vertical cluster exit whose gap to its target has only the
 * arrowhead's row (`paddingY: 3`) kept its start on the inner node and crossed
 * the wall. mermaid@12.3.0 starts the edge on the cluster's border (headless:
 * `[112,135] [112,239]`, the cluster's bottom wall to the target, label
 * mid-stroke). The exit now starts on the wall and the label sits beside the
 * stroke on the gap's one row. A label of two or more lines gets a row per
 * line in the gap instead. Without and with a layout provider.
 * (SVG has no analogue: its exits already start on the cluster border.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (src: string, hints: boolean, paddingY = 3): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none', paddingY })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const WIDE = 'a long label here'
const beside = (first: string): string =>
  `flowchart TD\n  ${first}\n  subgraph S\n    a\n  end\n  D --> E\n  S -->|${WIDE}| C\n`

const exit = (dir: string, label: string): string =>
  `flowchart ${dir}\n  subgraph S\n    a\n  end\n  S -->|${label}| C\n`

describe('a labelled vertical exit with one row to its target starts on the wall (#3295)', () => {
  for (const hints of [false, true]) {
    const mode = hints ? 'with' : 'without'

    it(`TD ${mode} a layout provider`, () => {
      const lines = render(exit('TD', 'x'), hints)
      const wall = lines.findIndex((l) => l.startsWith('└'))
      expect(lines[wall]).toMatch(/^└─+┬─+┘$/)
      expect(lines[wall + 1]).toMatch(/^ +▼ x$/)
      // The member's border is whole and no stroke runs inside the cluster.
      expect(lines[wall - 2]).toMatch(/^│ └─+┘ │$/)
      expect(lines[wall - 1]).toMatch(/^│ +│$/)
    })

    it(`BT ${mode} a layout provider`, () => {
      const lines = render(exit('BT', 'x'), hints)
      const wall = lines.findIndex((l) => l.startsWith('┌') && l.includes('┴'))
      expect(lines[wall]).toMatch(/^┌─+┴─+┐$/)
      expect(lines[wall - 1]).toMatch(/^ +▲ x$/)
    })

    it(`LR and RL keep their label on the run ${mode} a layout provider`, () => {
      for (const dir of ['LR', 'RL']) {
        const out = render(exit(dir, 'x'), hints).join('\n')
        expect(out).toMatch(/─x─|─ x ─|x/)
        expect(out.split('x').length - 1).toBe(1)
      }
    })

    it(`a wide label is drawn whole beside the arrowhead ${mode} a layout provider`, () => {
      const lines = render(exit('TD', 'a long label'), hints)
      const wall = lines.findIndex((l) => l.startsWith('└'))
      expect(lines[wall]).toMatch(/^└─+┬─+┘$/)
      expect(lines[wall + 1]).toContain('▼ a long label')
    })

    it(`a label with a stroke to its right is drawn once, whole ${mode} a layout provider`, () => {
      for (const first of ['Fwide_wide_wide', 'X']) {
        const out = render(beside(first), hints).join('\n')
        expect(out.split(WIDE).length - 1).toBe(1)
      }
    })

    // A label of two or more lines cannot sit beside the arrowhead: the gap
    // grows (grid.ts) and the exit starts on the wall, the line showing on
    // both sides of the label. mermaid@12.3.0, `one<br/>two`: the edge runs
    // [112,135] [112,263] from the cluster's bottom wall (y 12 + 123), the
    // label mid-stroke at (112, 199), line above and below it.
    const LABELS: [string, string[]][] = [
      ['one<br/>two', ['one', 'two']],
      ['one<br/>two<br/>three', ['one', 'two', 'three']],
      ['one<br/>two<br/>three<br/>four', ['one', 'two', 'three', 'four']],
    ]
    for (const [label, words] of LABELS) {
      for (const paddingY of [3, 5]) {
        it(`TD paddingY ${paddingY}: ${words.length} lines sit on the stroke below the wall ${mode} a layout provider`, () => {
          const lines = render(exit('TD', label), hints, paddingY)
          const wall = lines.findIndex((l) => l.startsWith('└'))
          expect(lines[wall]).toMatch(/^└─+┬─+┘$/)
          const gap = lines.slice(wall + 1).map((l) => l.trim())
          const end = gap.indexOf('▼')
          // A stroke row, the label a row per line, a stroke row, the
          // arrowhead: the label is centred on the stroke the reader sees.
          expect(gap.slice(0, end + 1)).toEqual(['│', ...words, '│', '▼'])
          // The member's border is whole and no stroke runs inside the cluster.
          expect(lines[wall - 2]).toMatch(/^│ └─+┘ │$/)
          expect(lines[wall - 1]).toMatch(/^│ +│$/)
        })

        it(`BT paddingY ${paddingY}: ${words.length} lines sit on the stroke above the wall ${mode} a layout provider`, () => {
          const lines = render(exit('BT', label), hints, paddingY)
          const wall = lines.findIndex(
            (l) => l.startsWith('┌') && l.includes('┴'),
          )
          expect(lines[wall]).toMatch(/^┌─+┴─+┐$/)
          const gap = lines.slice(0, wall).map((l) => l.trim())
          const head = gap.indexOf('▲')
          expect(gap.slice(head)).toEqual(['▲', '│', ...words, '│'])
          // Nothing of the label is left inside the frame.
          for (const w of words)
            expect(lines.slice(wall).join('\n')).not.toContain(w)
        })
      }
    }

    it(`LR keeps its gap: the rows are a vertical flow's ${mode} a layout provider`, () => {
      const lines = render(exit('LR', 'one<br/>two'), hints)
      expect(lines.join('\n')).toContain('one')
      expect(lines.length).toBe(render(exit('LR', 'x'), hints).length)
    })
  }

  // Where the cells on the stroke are another edge's (the reciprocal edge
  // shares the stroke here), the label keeps the placement it had: beside it.
  it('a two-line label whose stroke is shared stays beside the stroke, whole', () => {
    const lines = render(
      'flowchart TD\n  subgraph S\n    a\n  end\n  S -->|one<br/>two| C\n  C -->|back<br/>edge| S\n',
      false,
    )
    expect(lines.some((l) => /│ one$/.test(l))).toBe(true)
    expect(lines.some((l) => /▼ two$/.test(l))).toBe(true)
  })

  // Without a provider `D --> E` runs down beside the exit, so the cells right
  // of the arrowhead are another edge's.
  it('takes the left of the arrowhead when the right is another stroke', () => {
    const lines = render(beside('Fwide_wide_wide'), false)
    const wall = lines.findIndex((l) => /^ *└─+┬─+┘/.test(l))
    expect(lines[wall + 1]).toContain(`${WIDE} ▼`)
  })

  it('keeps the member start when neither side of the arrowhead is free', () => {
    const lines = render(beside('').replace('\n  \n', '\n'), false)
    expect(lines.some((l) => /^│ └─+┬─+┘ │/.test(l))).toBe(true)
    expect(lines.some((l) => /^└─+┼─+┘/.test(l))).toBe(true)
  })
})

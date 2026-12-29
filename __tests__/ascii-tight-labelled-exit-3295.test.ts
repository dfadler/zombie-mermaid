/**
 * #3295: a labelled vertical cluster exit whose gap to its target has only the
 * arrowhead's row (`paddingY: 3`) kept its start on the inner node and crossed
 * the wall. mermaid@12.3.0 starts the edge on the cluster's border (headless:
 * `[112,135] [112,239]`, the cluster's bottom wall to the target, label
 * mid-stroke). The exit now starts on the wall and the label sits beside the
 * stroke on the gap's one row. Without and with a layout provider.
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

    it(`a two-line label keeps the member start ${mode} a layout provider`, () => {
      const lines = render(exit('TD', 'one<br/>two'), hints)
      const out = lines.join('\n')
      expect(out).toContain('one')
      expect(out).toContain('two')
      // One row cannot hold two lines: the stroke still leaves the member.
      expect(lines.some((l) => /^│ └─+┬─+┘ │$/.test(l))).toBe(true)
    })
  }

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

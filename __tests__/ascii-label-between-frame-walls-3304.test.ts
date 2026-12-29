/**
 * #3304: an edge label in the gap between two frames was drawn wall to wall
 * (`┼stores┼`), with no stroke cell either side: the gap was sized for the
 * label alone and each wall took the cell where the stroke should be.
 * mermaid@12.3.0 centres the label between the two frames with the line
 * visible on both sides of it (class namespaces `Domain` and `Infra`: walls at
 * x 316 and 458, `stores` from 366 to 408).
 *
 * `widenGapsForCrossingLabels` (grid.ts) now widens the gap until the label
 * touches neither wall, and widens the gap column, not a node's own border
 * column, so both walls keep their crossing. With and without a layout
 * provider. SVG has no analogue: its labels are not sized in cells.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints: boolean, o: object = {}): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none', ...o })
  } finally {
    registerAsciiLayout(undefined)
  }
}

const namespaces = (dir: string): string => `classDiagram
  direction ${dir}
  namespace Domain {
    class Order
    class Item
  }
  namespace Infra {
    class Repo
  }
  Order "1" --> "*" Item : contains
  Repo ..> Order : stores
`

const frames = (dir: string): string => `graph ${dir}
subgraph one
    A -->|sends| B
end
subgraph two
    C -->|receives| D
end
B -->|data| C
`

describe('a label between two frame walls has a stroke cell either side (#3304)', () => {
  for (const hints of [false, true]) {
    const mode = hints ? 'with' : 'without'
    for (const dir of ['LR', 'RL']) {
      it(`class namespaces ${dir} ${mode} a layout provider: ┼┄stores┄┼, both walls crossed`, () => {
        const out = draw(namespaces(dir), hints)
        expect(out).toMatch(/┼┄stores┄┼/)
        expect(out).not.toMatch(/┼stores|stores┼/)
      })

      it(`flowchart frames ${dir} ${mode} a layout provider: ┼─data─┼`, () => {
        expect(draw(frames(dir), hints)).toMatch(/┼─data─┼/)
      })
    }

    it(`ASCII charset ${mode} a layout provider: -data- between the two walls`, () => {
      const row = draw(frames('LR'), hints, { useAscii: true })
        .split('\n')
        .find((r) => r.includes('data'))!
      // `+` is B's border; then the stroke, wall, stroke, label, stroke, wall.
      expect(row).toMatch(/B \+---data-->\| C/)
    })
  }

  it('the source box keeps its start on its own border, not out on the wall', () => {
    // Widening a node's own column moved the edge's start two cells off the
    // box and onto the wall, which then lost its crossing.
    const row = draw(namespaces('LR'), false)
      .split('\n')
      .find((r) => r.includes('stores'))!
    expect(row).toMatch(/│ {6}├┄┼┄stores┄┼>│/)
  })
})

describe('labels the widening leaves alone (#3304)', () => {
  it('a label beside a single frame wall keeps its gap', () => {
    const row = draw('graph LR\nsubgraph one\n  A\nend\nA -->|data| C', false)
      .split('\n')
      .find((r) => r.includes('data'))!
    expect(row).toContain('├─┼data─►│ C │')
  })

  it('a label with room between the two walls is not widened further', () => {
    const row = draw(
      'graph LR\nsubgraph one\n  A\nend\nsubgraph two\n  C\nend\nA -->|a much longer label| C',
      false,
    )
      .split('\n')
      .find((r) => r.includes('a much longer label'))!
    expect(row).toMatch(/┼─a much longer label─┼/)
  })
})

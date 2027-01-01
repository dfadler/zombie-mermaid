/**
 * #3295: an exit that turns under the frame beside a member's edge. Without and
 * with a layout provider, in TD and BT.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'
import { crossingCount } from '../packages/ascii-renderer/src/stroke-crossings.ts'

const render = (src: string, hints: boolean): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

describe("an exit beside a member's edge (#3295)", () => {
  // #3295, the exit beside a member's edge. mermaid@12.3.0: `S --> C` is
  // `[154,135] [154,165] [209,165] [209,253] [170,253] [170,273]`, from the
  // bottom wall (y 135) on a point of its own beside `a --> B`
  // (`[142,111] [142,145] ...`).
  const BESIDE = 'subgraph S\n    a\n  end\n  a --> B\n  B --> C\n  S -->|x| C'
  for (const hints of [false, true]) {
    for (const dir of ['TD', 'BT']) {
      it(`${dir}: an exit beside a member's edge starts on the wall on its own port ${hints ? 'with' : 'without'} a layout provider`, () => {
        const lines = render(`flowchart ${dir}\n  ${BESIDE}\n`, hints)
        // The frame's flow-side wall: below every node box in TD, above the
        // member in BT.
        const walls = lines
          .map((l) => l.trim())
          .filter((l) => (dir === 'TD' ? /^└.*┬.*┘$/ : /^┌.*┴.*┐$/).test(l))
        const wall = dir === 'TD' ? walls[0]! : walls[walls.length - 1]!
        // Its own tee, and the member's edge crossing: two marks on the wall.
        expect(wall.match(/[┼┬┴]/g)).toHaveLength(2)
        // The run turns past the wall, never along it.
        expect(wall).not.toMatch(/[├┤]/)
      })
    }
  }

  it('counts a crossing at a point a straight run passes through, not a fork', () => {
    const down = [
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 4 },
    ]
    const across = [
      { x: 0, y: 2 },
      { x: 4, y: 2 },
    ]
    expect(crossingCount(down, across)).toBe(1)
    expect(crossingCount(across, down)).toBe(1)
    // A run that forks off the stroke.
    expect(
      crossingCount(down, [
        { x: 2, y: 2 },
        { x: 4, y: 2 },
      ]),
    ).toBe(0)
  })

  // Where a port of its own would put the exit across an edge it did not cross,
  // it keeps the shared stroke: mermaid@12.3.0 orders the ports so that neither
  // crosses (on the wall, `b --> D` at x 277, x2 at 289, one4 at 301; x0 at 90
  // and the exit at 117), which this renderer does not do.
  const REFUSED: [string, string][] = [
    [
      "another exit's run",
      'subgraph S\n    a\n    b\n    a --> b\n  end\n  b -->|lab0| D\n  a -->|longer one1| E\n  S -->|x2| D\n  S -->|longer one3| E\n  S -->|one4<br/>two4| C',
    ],
    [
      "a member edge's run",
      'subgraph S\n    a\n  end\n  a -->|x0| C\n  S --> C\n  S -->|x2| C\n  S --> C',
    ],
  ]
  for (const [name, body] of REFUSED) {
    for (const dir of ['TD', 'BT']) {
      it(`${dir}: an exit keeps the shared stroke rather than cross ${name}`, () => {
        const lines = render(`flowchart ${dir}\n  ${body}\n`, true)
        // The frame's flow-side wall, with whatever runs past it on the row.
        const walls = lines.flatMap(
          (l) =>
            l.match(dir === 'TD' ? /└[─┬┼]*┼[─┬┼]*┘/g : /┌[─┴┼]*┼[─┴┼]*┐/g) ??
            [],
        )
        expect(walls).toHaveLength(1)
        expect(walls[0]!.match(/[┼┬┴]/g)).toHaveLength(3)
      })
    }
  }

  // An exit into another frame keeps the routed column: its drawn path starts
  // there, so a tee moved over would have no stroke under it.
  for (const dir of ['TD', 'BT']) {
    it(`${dir}: an exit into another frame leaves no tee without a stroke`, () => {
      const lines = render(
        `flowchart ${dir}\n  subgraph S\n    a\n  end\n  subgraph T\n    c\n  end\n  a --> B\n  B --> T\n  S -->|x| T\n`,
        false,
      )
      // S's flow-side wall: only the member edge's crossing is on it.
      const walls = lines.filter((l) => /^[└┌].*┼.*[┘┐]$/.test(l))
      expect(walls).toHaveLength(1)
      expect(walls[0]).not.toMatch(/[┬┴]/)
    })
  }

  for (const dir of ['TD', 'BT']) {
    it(`snapshots SVG and ASCII, ${dir}`, () => {
      const src = `flowchart ${dir}\n  ${BESIDE}\n`
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(render(src, false).join('\n')).toMatchSnapshot('ascii-grid')
      expect(render(src, true).join('\n')).toMatchSnapshot('ascii-hints')
    })
  }
})

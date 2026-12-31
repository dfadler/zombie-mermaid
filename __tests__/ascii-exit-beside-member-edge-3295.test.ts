/**
 * #3295: an exit that turns under the frame beside a member's edge. Without and
 * with a layout provider, in TD and BT.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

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

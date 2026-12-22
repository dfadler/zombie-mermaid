/**
 * #3311 (property seed 42, bare package): a dotted edge that runs back round
 * the column along the first grid row left its label no row above the run. The
 * placement slid the text up to row -1, off the canvas, and `AaaA0a` vanished.
 * A placement above the canvas now counts as taken, so the label lands on the
 * row below the run. Without and with a layout provider, all four directions.
 * (SVG has no analogue: labels sit on their paths there.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0("U45")
  n1("7P09")
  n2["AjVayuy"]
  n3(["2muou31L"])
  n3 --> n0
  n3 --> n2
  n2 --> n3
  n2 -.->|AaaA0a| n0
  n3 --> n1
  n2 -.-> n1
`

describe('a label on a run along the first row stays on the canvas (#3311)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['LR', 'RL', 'TD', 'BT']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider`, () => {
        if (hints) registerAsciiLayout(asciiLayoutProvider)
        let text: string
        try {
          text = renderMermaidASCII(source(dir), { colorMode: 'none' })
        } finally {
          registerAsciiLayout(undefined)
        }
        expect(text).toContain('AaaA0a')
      })
    }
  }
})

/**
 * #3267 (property seed 189): a reciprocal pair (`n3 -->|A00| n0`, `n0 -->|a| n3`)
 * whose bent routes share one run centred both labels on the same cell, so `a`
 * was overwritten by `A00`. The later label now slides clear, keeping a blank
 * cell. Both with and without a layout provider. (SVG has no analogue: labels
 * sit on separate paths there.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0["b9tr7"]
  n1(["w2N33"])
  n2(["Bm4k5"])
  n3["jIr3Jm"]
  n4("3A6eJh")
  n3 -->|A00| n0
  n0 -->|a| n3
  n1 --> n0
  n0 --> n1
  n0 -.-> n2
  n2 -->|A000| n3
  n2 --> n4
`

describe('a reciprocal pair on one run keeps both labels (#3267)', () => {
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
        // `a` is a whole word on some row, not glued to another label.
        expect(text).toMatch(/(^|[^A-Za-z0-9])a([^A-Za-z0-9]|$)/m)
        // Whole-token checks: `A00` is also the prefix of `A000`.
        expect(text).toMatch(/(^|[^A-Za-z0-9])A00([^A-Za-z0-9]|$)/m)
        expect(text).toMatch(/(^|[^A-Za-z0-9])A000([^A-Za-z0-9]|$)/m)
        expect(text).not.toMatch(/aA00|A00a/)
      })
    }
  }
})

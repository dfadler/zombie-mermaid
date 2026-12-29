/**
 * #3318 (provider property sweep, TD/BT seed 45): two labelled edges into one
 * node shared a horizontal run too short for both texts, both labels were
 * centred on the same cell and `A` vanished under `Aa`. The later label now
 * moves to a free spot along its own path. Without and with a layout provider,
 * all four directions. (SVG has no analogue: labels sit on their paths there.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0["992Qm"]
  n1("728")
  n2(["zRy"])
  n3["1J48"]
  n2 -->|A| n0
  n1 --> n0
  n1 --> n2
  n0 --> n3
  n3 -->|0| n2
  n2 -->|Aa| n0
`

describe('two labels on one short run are both drawn (#3318)', () => {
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
        // `A` once on its own and once inside `Aa`.
        expect(text.split('A').length - 1).toBe(2)
        expect(text).toContain('Aa')
        expect(text.split('0').length - 1).toBe(1)
      })
    }
  }
})

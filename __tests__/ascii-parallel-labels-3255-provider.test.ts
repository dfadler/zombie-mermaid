/** #3255, with the CLI's layout provider registered (the other half of the test beside the renderer's own). */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const DIRECTIONS = ['TD', 'LR', 'RL', 'BT'] as const

describe('both labels of two parallel edges are drawn with a provider (#3255)', () => {
  for (const d of DIRECTIONS) {
    it(d, () => {
      registerAsciiLayout(asciiLayoutProvider)
      const out = renderMermaidASCII(
        `flowchart ${d}\n  n0(["dsgu"])\n  n1["u"]\n  n2["c"]\n  n3["O77AB6t"]\n  n2 --> n1\n  n2 --> n0\n  n0 -->|0aAaAA0A| n3\n  n1 --> n2\n  n0 -->|A0AAaaAA| n3\n  n2 --> n0`,
        { colorMode: 'none', layoutHints: true },
      )
      expect(out).toContain('0aAaAA0A')
      expect(out).toContain('A0AAaaAA')
    })
  }
})

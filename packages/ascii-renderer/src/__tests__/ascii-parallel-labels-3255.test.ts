import { describe, expect, it } from 'vitest'
import { renderMermaidASCII } from '@zombie-mermaid/ascii-renderer'

// #3255: two labelled edges between the same nodes that were not spread draw
// on one stroke. The twin's own stroke blocked every slide, so both labels
// stayed on the run and the later one overwrote the earlier. The run is now
// widened to hold both. No layout provider is registered here, which is the
// path the package gives its users (and the property test) by default.
const DIRECTIONS = ['TD', 'LR', 'RL', 'BT'] as const

export const sources = {
  // The shrunk property-test counterexample (FC_SEED=8, RL).
  counterexample: (d: string) =>
    `flowchart ${d}\n  n0(["dsgu"])\n  n1["u"]\n  n2["c"]\n  n3["O77AB6t"]\n  n2 --> n1\n  n2 --> n0\n  n0 -->|0aAaAA0A| n3\n  n1 --> n2\n  n0 -->|A0AAaaAA| n3\n  n2 --> n0`,
  minimal: (d: string) =>
    `flowchart ${d}\n  a["alpha"]\n  b["omega"]\n  a -->|first1234| b\n  a -->|second567| b`,
}

describe('both labels of two parallel edges are drawn (#3255, no provider)', () => {
  for (const [name, make] of Object.entries(sources)) {
    for (const d of DIRECTIONS) {
      it(`${name} ${d}`, () => {
        const out = renderMermaidASCII(make(d), { colorMode: 'none' })
        const labels =
          name === 'minimal'
            ? ['first1234', 'second567']
            : ['0aAaAA0A', 'A0AAaaAA']
        for (const label of labels) expect(out).toContain(label)
      })
    }
  }
})

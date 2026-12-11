import { describe, expect, it } from 'vitest'
import { renderMermaidASCII } from '@zombie-mermaid/ascii-renderer'

// #3239: two labelled edges into one node shared a run, and each label slid
// off it to the same row, so the later one overwrote the earlier ("aaA0A" and
// "A0AA" came out as "a0AA"). An earlier label is now taken where it is drawn.
const DIRECTIONS = ['TD', 'LR', 'RL', 'BT'] as const

const sources = {
  // The shrunk property-test counterexample (FC_SEED=167211084).
  counterexample: (d: string) =>
    `flowchart ${d}\n  n0["3h"]\n  n1["G3"]\n  n2("m4SXPsU")\n  n3["4"]\n  n4["Sbj9"]\n  n1 --> n4\n  n0 --> n3\n  n3 --> n0\n  n1 -->|A0AA| n3\n  n2 -->|aaA0A| n3`,
  minimal: (d: string) =>
    `flowchart ${d}\n  a["G3"]\n  b("m4SXPsU")\n  c["4"]\n  a -->|A0AA| c\n  b -->|aaA0A| c`,
  fanOut: (d: string) =>
    `flowchart ${d}\n  c["4"]\n  a["G3"]\n  b("m4SXPsU")\n  c -->|A0AA| a\n  c -->|aaA0A| b`,
}

describe('every label of a fan-in or fan-out is drawn whole (#3239)', () => {
  for (const [name, make] of Object.entries(sources)) {
    for (const d of DIRECTIONS) {
      it(`${name} ${d}`, () => {
        const out = renderMermaidASCII(make(d), { colorMode: 'none' })
        expect(out).toContain('A0AA')
        expect(out).toContain('aaA0A')
      })
    }
  }
})

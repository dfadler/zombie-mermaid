/**
 * #3311 (property seed 42, layout provider): two labelled parallel edges
 * `n3 -> n2`. The second took the grid's side face (out of n3's bottom, in by
 * n2's near side), a route that doubled back on its own lane with a zero-length
 * label segment, so its label landed on the first one's (`aAAA0a`). ELK and
 * mermaid@12.3.0 leave both edges by the flow face; so does the group now.
 *
 * A Z whose vertical sits beside the source (ELK bend < 0.5) is a two-cell stub
 * out of the node: the label goes on the long run, not over the node's text
 * (found by the provider property sweep once the faces moved). SVG has no
 * analogue: labels sit on their paths there.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (src: string): string => {
  registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

// Whole-token match without a dynamic RegExp (Semgrep detect-non-literal-regexp).
const word = (text: string, w: string): boolean =>
  text.split(/[^A-Za-z0-9]+/).includes(w)

describe('parallel edges leave by the flow face with their labels apart (#3311)', () => {
  for (const dir of ['LR', 'RL', 'TD', 'BT']) {
    it(`${dir}: both labels of n3 -> n2 are whole words`, () => {
      const text = render(`flowchart ${dir}
  n0("a")
  n1("b")
  n2["c"]
  n3(["d"])
  n0 -.->|a| n2
  n3 -->|0| n1
  n3 ==>|a| n2
  n3 -.->|AAAA0a| n2
`)
      expect(word(text, 'AAAA0a')).toBe(true)
      expect(text).not.toMatch(/aAAA0a|AAAA0aa/)
    })

    it(`${dir}: a label on a stub run keeps the node's text`, () => {
      const text = render(`flowchart ${dir}
  n0(["M"])
  n1("NzTrCi")
  n2(["0cRX"])
  n0 -->|a0aA| n1
  n2 -->|0Aa0| n1
  n2 --> n1
`)
      expect(word(text, '0Aa0')).toBe(true)
      expect(text).toContain('0cRX')
    })
  }

  // The other side of the stub rule: a bend beside the target (ELK bend >= 0.5)
  // has its label on the run out of the source. mermaid@12.3.0 routes
  // `n3 --> n4` as [301,105] [224,105] [224,118] [184,118] with `a0` at
  // (252, 104), on the first run; the label used to sit on the stub into the
  // target (#3317).
  it('RL: a bend beside the target has its label on the run out of the source', () => {
    const text = render(`flowchart RL
  n0("9Y")
  n1("5qw38")
  n2(["3VwM8"])
  n3("5wHhG6")
  n4(["JEwPcGu"])
  n5("x72")
  n3 -->|a0| n4
  n1 --> n5
  n2 -.-> n3
  n5 --> n4
  n2 --> n4
  n5 -->|a00A| n3
  n5 --> n2
`)
    expect(word(text, 'a0')).toBe(true)
    expect(text).toMatch(/─a0─+┤ 5wHhG6/)
    expect(text).not.toContain('◄a0┘')
  })
})

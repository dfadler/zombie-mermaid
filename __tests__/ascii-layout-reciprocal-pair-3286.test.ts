// #3286: with the provider, a reciprocal pair breaks the way mermaid@12.3.0 does:
// the first-declared edge is the forward one, so its target sits below / right.
// #3288: and the two edges into the narrow `020` keep an arrowhead each.
import { describe, expect, it } from 'vitest'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { layoutFlowchartSync } from '@zombie-mermaid/svg-renderer'
import { renderMermaidASCII } from '../src/index.ts'

const src = (d: string): string => `flowchart ${d}
  n0("Sk6Wy0PP")
  n1["w44D8"]
  n2("t7G3g")
  n3(["020"])
  n2 -->|6| n0
  n2 --> n3
  n1 --> n3
  n1 --> n2
  n0 -.-> n2`

describe('legacy-size layout cycle break (#3286)', () => {
  it.each([
    ['TD', 'y'],
    ['LR', 'x'],
  ] as const)('%s puts n0 after n2', (dir, axis) => {
    const p = layoutFlowchartSync(parseMermaid(src(dir)) as never, {
      legacyNodeSizes: true,
    })
    const at = (id: string): number => p.nodes.find((n) => n.id === id)![axis]
    expect(at('n0')).toBeGreaterThan(at('n2'))
  })

  // Two edges ending on one cell of a face share one arrowhead (#3288).
  it.each(['TD', 'BT', 'LR', 'RL'])(
    '%s draws one arrowhead per edge (no merged ends)',
    (dir) => {
      const out = renderMermaidASCII(src(dir), { colorMode: 'none' })
      expect(out.match(/[▲▼◄►]/g)).toHaveLength(5)
    },
  )
})

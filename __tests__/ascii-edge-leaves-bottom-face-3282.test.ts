/**
 * #3282: the shrunk property counterexample (FC_SEED=2081557193). In an LR
 * feedback cycle `n0 --> n3` leaves n0's bottom face for a target below and to
 * the right; the fallback route ran its first leg along n0's own block row, and
 * a port shift then pulled that run up onto n0's text row (`011l─────┼`). The
 * route must step out of the face first, so every node's text stays whole.
 * Both with and without a layout provider; RL mirrors it. (SVG has no
 * analogue: this is the grid's own fallback route.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0["011lyBqc"]
  n1("P9PWY9")
  n2(["8e0i1"])
  n3("P")
  n3 -.-> n0
  n1 --> n0
  n0 -.->|q| n1
  n0 --> n3
`

const draw = (dir: string, hints: boolean): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source(dir), { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

describe('a route below and beyond leaves the right face, not over the source text (#3282)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['LR', 'RL']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider`, () => {
        const text = draw(dir, hints)
        for (const t of ['011lyBqc', 'P9PWY9', '8e0i1', 'q']) {
          expect(text).toContain(t)
        }
        // `q` is the label, once: the node text above holds no `q` of its own
        // to be counted instead of it.
        expect(text.split('q').length - 1).toBe(2)
        // The solid `n0 --> n3` leaves n0's right face, as mermaid draws it,
        // not its bottom face: the bottom border stays one unbroken run.
        if (!hints) expect(text).toMatch(/└─{11}┘/)
      })
    }
  }
})

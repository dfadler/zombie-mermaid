/**
 * #3318 (provider label sweep, RL seed 45): with a layout provider, a fan-out
 * edge's Z was bent beside its source whatever ELK said, and its label went on
 * the last leg to match. mermaid@12.3.0 routes `n3 --> n1` as
 * `[612,75] [480,75] [480,45] [460,45]`: the vertical beside the target `728`,
 * the label `aAaAAAa0` at x 536 on the run out of `1J48`.
 *
 * A hinted Z whose three legs lie in one gap column is now bent at ELK's hint
 * (`planJogRows`) and the bend chooses the label's run (`determineLabelLine`).
 * A Z that spans ranks (seed 12's `JwKB0r2c`) keeps the bend beside its source
 * and the label on the long run. Without a provider nothing changes.
 * SVG has no analogue: its routes are ELK's own.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints: boolean): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const seed45 = (dir: string): string => `flowchart ${dir}
  n0["992Qm"]
  n1("728")
  n2(["zRy"])
  n3["1J48"]
  n1 ==> n0
  n1 -->|0Aa| n2
  n3 -->|aAaAAAa0| n1
  n0 --> n3
  n3 ==> n2
  n2 ==> n0
`
const seed12 = `flowchart RL
  n0(["3yyrnb0d"])
  n1["xUlLMQ"]
  n2(["MHo"])
  n3("FvE0Z3vi")
  n4("QAV6h4ti")
  n5("v94mID6Z")
  n2 ---|0| n4
  n5 ==> n0
  n3 -->|63B4| n2
  n3 ---|JwKB0r2c| n0
  n0 -.->|y1RSQ58Y| n2
`
const fanIn = `flowchart LR
  A --> B
  A -->|first| C
  B -->|second| C
  A -->|third| D
  C -->|fourth| D
  B -->|fifth| D
  B -->|sixth| D
  A -->|seventh| D
`

describe('a hinted fan-out Z in one gap bends where ELK bends it (#3318)', () => {
  it('RL seed 45: the vertical beside `728`, `aAaAAAa0` on the run out of `1J48`', () => {
    const rows = draw(seed45('RL'), true)
    const at = rows.findIndex((r) => r.includes('aAaAAAa0'))
    expect(rows[at]).toMatch(/^\( {6}\) {17}└─+aAaAAAa0─┤ {6}│/)
    // The arrowhead on the face of `728`, the corner a cell off it.
    const head = rows.findIndex((r) => r.includes('│◄┐'))
    expect(rows[head]).toMatch(/│ {5}│◄┐/)
    const col = rows[head]!.indexOf('┐')
    expect(rows[at]!.indexOf('└')).toBe(col)
    for (let y = head + 1; y < at; y++) expect(rows[y]![col]).toBe('│')
  })

  it('LR seed 45: the same, mirrored', () => {
    const rows = draw(seed45('LR'), true)
    const at = rows.findIndex((r) => r.includes('aAaAAAa0'))
    expect(rows[at]).toMatch(/│ {6}├─aAaAAAa0─+┘/)
    const head = rows.findIndex((r) => r.includes('┌►│'))
    expect(rows[at]!.indexOf('┘')).toBe(rows[head]!.indexOf('┌'))
  })

  // mermaid@12.3.0 steps `n3 ---|JwKB0r2c| n0` twice, once beside each end
  // (#3317, `ascii-two-step-edge-3317.test.ts`): the bend beside the source
  // stays, and the run turns once more into the target.
  it('RL seed 12: an edge across two ranks keeps its bend beside the source, the label in the long run', () => {
    const rows = draw(seed12, true)
    expect(rows.find((r) => r.includes('JwKB0r2c'))).toMatch(/┌─+JwKB0r2c─+┘/)
  })

  it('LR: an unlabelled fan-out Z is bent at the hint too', () => {
    // mermaid@12.3.0 bends `A --> B` at x 184 of 164 to 224, a third of the
    // way: column 3 of the 7-cell gap, two stroke cells out of `A`.
    const rows = draw(fanIn, true)
    expect(rows.find((r) => r.includes('►│   ├─────'))).toMatch(/^ {7}┌─{3}►│/)
    expect(rows.find((r) => /^│ {3}├─+┘ │/.test(r))).toMatch(/^│ {3}├──┘ │/)
  })
})

describe('without a provider the fan-out bend is the grid’s own (#3318)', () => {
  it('RL seed 45: straight labelled strokes', () => {
    expect(draw(seed45('RL'), false).join('\n')).toMatch(
      /◄─0Aa─+┤ 728 │◄─aAaAAAa0─┤ 1J48 │/,
    )
  })

  it('LR seed 45: the same, mirrored', () => {
    expect(draw(seed45('LR'), false).join('\n')).toMatch(
      /│ 1J48 ├─aAaAAAa0─►│ 728 ├─+0Aa─►/,
    )
  })
})

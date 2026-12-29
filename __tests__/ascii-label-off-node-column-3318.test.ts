/**
 * #3318 (RL seed 45, layout provider): the label `0Aa` was lost. The other
 * label, `aAaAAAa0` on `n3 --> n1`, had been put beside the last leg of its
 * route, which runs up `n1`'s own border column; widening that column for the
 * label made `n1`'s box 16 wide, and `n1 --> n2`'s start and its label landed
 * inside the box. mermaid@12.3.0 puts each label on the run out of its source
 * (`0Aa` at x 257 on the run 310 to 204).
 *
 * In a horizontal flow a fan-out edge's label no longer goes on a last leg
 * that lies in a node's own column. With and without a layout provider (the
 * bare package routes this source straight and was not affected). SVG has no
 * analogue: it has no grid columns.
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

// Provider RL seeds 12 and 25 of the label sweep (#3317): the same shape, a
// label beside a leg in a node's own column, with a 21- and a 16-wide box.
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
const seed25 = `flowchart RL
  n0("j7I9GBD5")
  n1("RSd")
  n2["09"]
  n3["U07A7"]
  n4(["hJhk"])
  n5["TfQ3fe14"]
  n2 ---|k| n1
  n5 ==>|y| n4
  n0 ==>|y075v4| n2
  n2 -->|4| n3
  n2 ---|8bS4tXe| n4
  n5 ---|0k| n2
  n1 -->|key| n3
`

/** Every label appears as often as the source needs (labels and node texts holding it). */
const labelsWhole = (src: string, text: string): void => {
  const labels = [...src.matchAll(/\|(\w+)\|/g)].map((m) => m[1]!)
  const texts = [...src.matchAll(/n\d+\S*?"(\w+)"/g)].map((m) => m[1]!)
  for (const l of new Set(labels)) {
    const need = [...labels, ...texts].filter((t) => t.includes(l)).length
    expect(text.split(l).length - 1, l).toBeGreaterThanOrEqual(need)
  }
}

describe('a label never widens a node’s own column in a horizontal flow (#3318)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['RL', 'LR']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider: both labels drawn, the box keeps its width`, () => {
        const rows = draw(seed45(dir), hints)
        const text = rows.join('\n')
        expect(text).toContain('0Aa')
        expect(text).toContain('aAaAAAa0')
        // `728` is a 7-wide rounded box: 5 cells between its corners.
        expect(text).toMatch(/╭─{5}╮/)
        expect(text).not.toMatch(/╭─{6,}╮\n.*\n.*728/)
        // Each label has a stroke cell of its own edge on both sides.
        expect(text).toMatch(/─0Aa─/)
        expect(text).toMatch(/─aAaAAAa0─/)
      })
    }
  }

  for (const [name, src] of [
    ['12', seed12],
    ['25', seed25],
  ] as const) {
    it(`provider RL seed ${name}: every label is drawn whole`, () => {
      labelsWhole(src, draw(src, true).join('\n'))
    })
  }
})

describe('labels the rule leaves on their drop (#3318)', () => {
  it('TD: a fan-out edge that bends keeps its label on the drop into the target', () => {
    const rows = draw('graph TD\n  A -->|left| B\n  A -->|right| C', false)
    const left = rows.findIndex((r) => r.includes('left'))
    // Below the bar the two branches share, above the arrowheads.
    expect(left).toBeGreaterThan(rows.findIndex((r) => /[┌└].*[┐┘]/.test(r)))
    expect(left).toBeLessThan(rows.findIndex((r) => r.includes('▼')))
  })

  it('LR: a bent fan-out edge into a side face keeps the label on its last run', () => {
    const rows = draw('graph LR\n  A -->|up| B\n  A -->|down| C', false)
    expect(rows.find((r) => r.includes('up'))).toMatch(/up─*►│ B/)
    expect(rows.find((r) => r.includes('down'))).toMatch(/down─*►│ C/)
  })
})

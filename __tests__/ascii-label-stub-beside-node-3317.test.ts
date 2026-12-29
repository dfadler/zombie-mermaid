/**
 * #3317 (provider property sweep, RL seeds 12/25/46): the label of a Z whose
 * last leg is a one-grid-cell stub beside the target was centred on that stub
 * and drawn over the node's text (`(a YKNq0aAaA0`). mermaid@12.3.0 puts it on
 * the long run out of the source; the label now moves to that run when the
 * stub cannot hold it. Without and with a layout provider, all four directions.
 * (SVG has no analogue: labels sit on their paths there.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0["5Zgv9OZ"]
  n1(["YKNq"])
  n2(["keylec"])
  n3["cfq"]
  n2 --> n0
  n0 -->|0aAaA0a| n1
  n3 -.->|a| n1
`

const render = (dir: string, hints: boolean): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source(dir), { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

describe('a label on a one-cell stub beside a node moves to the long run (#3317)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['LR', 'RL', 'TD', 'BT']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider`, () => {
        const text = render(dir, hints)
        for (const whole of ['0aAaA0a', 'YKNq', '5Zgv9OZ', 'keylec', 'cfq'])
          expect(text).toContain(whole)
      })
    }
  }

  it('RL with a provider: the label sits on the run out of the source, a stroke cell each side', () => {
    const rows = render('RL', true).split('\n')
    const row = rows.find((r) => r.includes('0aAaA0a'))!
    expect(row).toContain('5Zgv9OZ')
    expect(row).toMatch(/─0aAaA0a─/)
    // The stub into the target keeps its arrowhead, on its own cell of the face.
    expect(rows.some((r) => /^\( +\)◄─+┘/.test(r))).toBe(true)
  })
})

/**
 * Provider RL seeds 12, 25 and 45 (#3318): a label whose line lies in a node's
 * own column landed inside that node's box and was drawn over. It now moves to
 * a free spot beside its own path, so it is drawn whole. (The box that column
 * widened is still too wide: a layout defect, not covered here.)
 */
const inBox: Array<[name: string, label: string, body: string]> = [
  [
    'seed 12',
    'y1RSQ58Y',
    `  n0(["3yyrnb0d"])
  n1["xUlLMQ"]
  n2(["MHo"])
  n3("FvE0Z3vi")
  n4("QAV6h4ti")
  n5("v94mID6Z")
  n2 ---|0| n4
  n5 ==> n0
  n3 -->|63B4| n2
  n3 ---|JwKB0r2c| n0
  n0 -.->|y1RSQ58Y| n2`,
  ],
  [
    'seed 25',
    'key',
    `  n0("j7I9GBD5")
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
  n1 -->|key| n3`,
  ],
  [
    'seed 45',
    '0Aa',
    `  n0["992Qm"]
  n1("728")
  n2(["zRy"])
  n3["1J48"]
  n1 ==> n0
  n1 -->|0Aa| n2
  n3 -->|aAaAAAa0| n1
  n0 --> n3
  n3 ==> n2
  n2 ==> n0`,
  ],
]

describe('a label that would land inside a node box is drawn beside its path (#3317, #3318)', () => {
  for (const [name, label, body] of inBox) {
    for (const hints of [false, true]) {
      for (const dir of ['LR', 'RL', 'TD', 'BT']) {
        it(`${name} ${dir} ${hints ? 'with' : 'without'} a layout provider`, () => {
          if (hints) registerAsciiLayout(asciiLayoutProvider)
          let text: string
          try {
            text = renderMermaidASCII(`flowchart ${dir}\n${body}\n`, {
              colorMode: 'none',
            })
          } finally {
            registerAsciiLayout(undefined)
          }
          expect(text).toContain(label)
        })
      }
    }
  }
})

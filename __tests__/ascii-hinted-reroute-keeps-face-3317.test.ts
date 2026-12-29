/**
 * #3317, #3318 (provider label sweep, RL seeds 12/25/45/46): with a layout
 * provider, an edge whose port cell another line style already held was
 * re-routed as an L up its end node's own border column, into the corner or
 * the box (`╰───────┆`, `│   ▲ ├`), and its label rode that L's one run.
 * mermaid@12.3.0 ends each edge on its own point of the face, a Z bent beside
 * one node, the label on the long run on the other side of the bend.
 *
 * The re-route now keeps the first route (a port per edge is drawn from it),
 * the label takes the run ELK's bend leaves long, and the gap has room for it.
 * Without a provider nothing changes (the bare grid has no hinted faces).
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

const seed46 = (dir: string): string => `flowchart ${dir}
  n0["5Zgv9OZ"]
  n1(["YKNq"])
  n2(["keylec"])
  n3["cfq"]
  n2 --> n0
  n0 -->|0aAaA0a| n1
  n3 -.->|a| n1
`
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
const seed12 = (dir: string): string => `flowchart ${dir}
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
const seed25 = (dir: string): string => `flowchart ${dir}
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

/** Rows of the box that holds `text`, top border to bottom border. */
const boxRows = (rows: string[], text: string): string[] => {
  const mid = rows.findIndex((r) => r.includes(text))
  const top = rows.findLastIndex((r, i) => i < mid && /[╭┌]─+[╮┐]/.test(r))
  const bottom = rows.findIndex((r, i) => i > mid && /[╰└]/.test(r))
  return rows.slice(top, bottom + 1)
}

describe('a hinted edge whose port is taken ends on the face, not up the border (#3317, #3318)', () => {
  it('RL seed 46: both edges end on the face of `YKNq`, the label on the run out of `cfq`', () => {
    const rows = draw(seed46('RL'), true)
    const box = boxRows(rows, 'YKNq')
    // Two arrowheads against the face, the corners whole.
    expect(box.filter((r) => /^\(.*\)◄/.test(r))).toHaveLength(2)
    expect(box.at(-1)).toMatch(/^╰─+╯/)
    expect(rows.join('\n')).not.toMatch(/[▲▼]/)
    // mermaid@12.3.0: `a` at x 254 on the run 325 to 204 out of `cfq`.
    expect(rows.find((r) => r.includes('cfq'))).toMatch(/└┄+a┄+┤ +cfq/)
    expect(rows.find((r) => r.includes('0aAaA0a'))).toMatch(
      /┌─+0aAaA0a─+┤ 5Zgv9OZ/,
    )
  })

  it('LR seed 46: the same, mirrored', () => {
    const rows = draw(seed46('LR'), true)
    const box = boxRows(rows, 'YKNq')
    expect(box.filter((r) => /►\(/.test(r))).toHaveLength(2)
    expect(rows.find((r) => r.includes('cfq'))).toMatch(/cfq +├┄+a┄+┘/)
  })

  it('RL seed 45: no stroke or arrowhead inside `728`, `0Aa` on the run out of it', () => {
    const rows = draw(seed45('RL'), true)
    const box = boxRows(rows, '728')
    expect(box[0]).toMatch(/╭─{5}╮/)
    for (const r of box.slice(1, -1))
      expect(r).toMatch(/[│┤] (?: {3}|728) [│├]/)
    expect(box.at(-1)).toMatch(/╰─{5}╯/)
    // mermaid@12.3.0: `0Aa` at x 257 on the run 310 to 204 out of `728`.
    expect(rows.find((r) => r.includes('0Aa'))).toMatch(/┌─+0Aa─+┤ 728 │/)
    expect(rows.join('\n')).toMatch(/─aAaAAAa0─/)
    // `zRy` takes its arrowhead on the face.
    expect(boxRows(rows, 'zRy')[0]).toMatch(/^╭─+╮/)
  })

  it('RL seed 12: `MHo` keeps its corner, `y1RSQ58Y` stays on the run out of its source', () => {
    const rows = draw(seed12('RL'), true)
    const box = boxRows(rows, 'MHo')
    expect(box.at(-1)).toMatch(/╰─{6}╯/)
    expect(box.filter((r) => /\)◄/.test(r))).toHaveLength(2)
    expect(rows.find((r) => r.includes('y1RSQ58Y'))).toMatch(
      /└┄+y1RSQ58Y┄+ +3yyrnb0d/,
    )
    expect(rows.join('\n')).toMatch(/─JwKB0r2c─/)
  })

  it('RL seed 25: `0k` on the run into `09`, `8bS4tXe` with a stroke cell each side', () => {
    const rows = draw(seed25('RL'), true)
    // mermaid@12.3.0: `0k` at (795, 123) on the last run, 839 to 730 into `09`.
    const row = rows.find((r) => r.includes('0k'))!
    expect(row).toMatch(/┤ {4}├─+0k─+┐/)
    expect(boxRows(rows, '09').at(-1)).toMatch(/└─{4}┘/)
    // mermaid@12.3.0: `8bS4tXe` on the run beside `hJhk`, line on both sides.
    expect(rows.find((r) => r.includes('8bS4tXe'))).toMatch(/\)─+8bS4tXe─+┘/)
    expect(boxRows(rows, 'hJhk')[0]).toMatch(/╭─{7}╮/)
  })

  // The other side of the bend rule: ELK bends `n5 ==> n4` beside the target,
  // but the grid has to bend beside the source to pass `IA`'s column, so the
  // run out of the source is the stub and the label stays on the long run.
  it('LR: a Z the grid bends on the other side keeps its label on its long run', () => {
    const rows = draw(
      `flowchart LR
  n0["e7WH"]
  n1["84ySTg"]
  n2("5e")
  n3{"IA"}
  n4(["2F0GB4A"])
  n5(["E"])
  n1 -->|OW7ank| n4
  n3 --> n5
  n5 --- n3
  n2 -->|3| n2
  n5 ==>|RFSIx| n4
  n0 ---|300H| n5
  n0 -.-> n5
`,
      true,
    )
    expect(rows.find((r) => r.includes('RFSIx'))).toMatch(/┌━+RFSIx━+►\(/)
  })

  for (const dir of ['LR', 'RL', 'TD', 'BT']) {
    it(`${dir} with a provider: every label of the four seeds is drawn once, whole`, () => {
      for (const seed of [seed46, seed45, seed12, seed25]) {
        const src = seed(dir)
        const text = draw(src, true).join('\n')
        for (const [, label] of src.matchAll(/\|(\w{2,})\|/g))
          expect(text.split(label!).length - 1, label).toBe(1)
      }
    })
  }
})

describe('without a provider the routes are the grid’s own (#3317)', () => {
  it('RL seed 46: the second edge still shares the face cell', () => {
    const rows = draw(seed46('RL'), false)
    expect(rows.find((r) => /┄a┄/.test(r))).toMatch(/\)◄┄+a┄+┤/)
    expect(rows.join('\n')).toMatch(/┌─+0aAaA0a─+┤ 5Zgv9OZ/)
  })

  it('RL seed 45: straight labelled strokes, the box its own width', () => {
    const text = draw(seed45('RL'), false).join('\n')
    expect(text).toMatch(/◄─0Aa─+┤ 728 │◄─aAaAAAa0─┤/)
  })

  for (const [name, seed] of [
    ['12', seed12],
    ['25', seed25],
  ] as const) {
    it(`RL seed ${name}: every label is drawn`, () => {
      const src = seed('RL')
      const text = draw(src, false).join('\n')
      for (const [, label] of src.matchAll(/\|(\w+)\|/g))
        expect(text).toContain(label)
    })
  }
})

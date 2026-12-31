/**
 * #3346: two things mermaid@12.3.0 shows that the grid did not.
 *
 * 1. The line shows on both sides of an edge label. On a horizontal run with
 *    exactly two cells to spare, an even-width label was centred on the run's
 *    midpoint, which put both spare cells on its far side: it touched the run's
 *    start, a corner (`└Vw3cJj4T┄┄┐`) or a node's wall, where it could cover an
 *    arrowhead. It now sits a cell along, a stroke cell each side. With and
 *    without a layout provider, in a vertical flow (TD/BT), and never onto a
 *    cell where another edge crosses or joins the run.
 *
 * 2. Two edges between one pair of nodes in neighbouring layers and different
 *    columns are each a Z of their own. With a layout provider in a vertical
 *    flow the second took an offset lane, which has no room between
 *    neighbouring layers: it ran out along the gap's row and folded back under
 *    whichever edge ran there next (`┌────────┃─┴─┴───────┐`). It now takes the
 *    first one's Z on its own cells, each label beside its own leg. Left as
 *    they were: a pair whose two edges bend on different sides of the middle,
 *    a pair whose source has a back edge on its flow face, a pair with a
 *    labelled leg in the first grid column, LR/RL, and output without a
 *    provider.
 *
 * The SVG snapshots pin that renderer's output for the same sources: it draws
 * ELK's own routes already, and this change leaves it alone.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (source: string, hints: boolean): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source, { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

describe('a label on a horizontal run keeps a stroke cell each side (#3346)', () => {
  it('with a layout provider: two labels on runs between corners', () => {
    // Generator seed 15, sample 55.
    const src = `flowchart TD
  n0("S")
  n1("bE94Lt")
  n2["w2kO"]
  n3{"h"}
  n4(["HLh690"])
  n2 ---|K6Dw3I| n4
  n0 -.->|Vw3cJj4T| n4
  n2 ---|BFZK048b| n0
  n4 ==>|d| n2
  n3 --- n4
  n3 ---|qcz8| n0
`
    const out = render(src, true)
    expect(out).toContain('└┄Vw3cJj4T┄┐')
    expect(out).toContain('┌─qcz8─┘')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('without a layout provider: the same rule', () => {
    // Generator seed 1, sample 57.
    const src = `flowchart TD
  n0{"X7J4A"}
  n1{"h4JO63"}
  n2(["SYEWF7h"])
  n1 -->|y1WOT2| n2
  n1 ---|UMu| n0
  n1 ==>|O8ruqu3t| n2
  n1 -->|0L| n2
  n0 --> n2
`
    const out = render(src, false)
    expect(out).toContain('┌─y1WOT2─┘')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('another edge crosses the run beside the label: the label stays, the crossing shows', () => {
    const src = `flowchart TD
 N5-->|aaa|N1
 N4-->|cccc|N1
 N1-->|dddddddd|N4
 N6-->|eeeeeeee|N3
 N0-->|fffffff|N2
 N2-->|gggg|N4
 N4-->|hhhhhh|N6
 N4-->|iiiiiiiii|N1
 N2-->|jjjjj|N1
 N3-->|kkkkkkkkk|N1
`
    const out = render(src, true)
    expect(out).toContain('└dddddddd┼─┐')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a run that starts at a node wall: the arrowhead there is no longer covered', () => {
    // Generator seed 42, sample 30.
    const src = `flowchart TD
  n0{"497o25"}
  n1(["P4Bw"])
  n2("5")
  n3(["hFUa4"])
  n3 -->|uU2u| n1
  n1 --> n2
  n1 -->|DO1| n1
  n2 ==>|c9St72Zg| n1
  n2 -.->|OBH| n0
  n2 -.->|O| n1
`
    const out = render(src, true)
    expect(out).toContain(')◄c9St72Zg━┐')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })
})

/** Generator seed 30, sample 7: `n1 --> n0` twice, `n1` to `n2` twice. */
const pairs = (dir: string): string => `flowchart ${dir}
  n0["i4DHK2K"]
  n1(["xECVz"])
  n2["an09G5"]
  n3["B7i614y"]
  n4["2"]
  n1 -->|c| n0
  n0 -.-> n2
  n0 ==>|OJH6CQ| n3
  n1 ==>|33UNmi8| n2
  n2 -->|ref| n3
  n1 -->|7| n0
  n0 -.->|P| n2
  n1 -.->|4| n2
`

describe('two edges between one pair of nodes are each a Z of their own (#3346)', () => {
  it('TD with a layout provider: four stems, no edge drawn over another', () => {
    const out = render(pairs('TD'), true)
    const rows = out.split('\n')
    // mermaid@12.3.0: four ports on `xECVz` (x 244, 275, 305, 336).
    expect(out).toContain('╰─┬─┬─┬─┬──╯')
    // The second `n1 --> n0` ran along the gap row under the thick edge.
    expect(out).not.toMatch(/┃─┴/)
    // Each of the pair enters `i4DHK2K` on a cell of its own, its label on
    // its own stroke: stroke above and below each.
    for (const label of ['c', '7']) {
      const y = rows.findIndex((r) => new RegExp(` ${label} `).test(r))
      const x = rows[y]!.search(new RegExp(` ${label} `)) + 1
      expect([rows[y - 1]![x], rows[y + 1]![x]], label).toEqual(['│', '│'])
    }
    expect(rows.find((r) => r.includes('┌─────────┐'))).toBeDefined()
    expect(rows[rows.findIndex((r) => r.includes('┌─────────┐')) - 1]).toMatch(
      /▼ ▼/,
    )
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(pairs('TD'))).toMatchSnapshot('svg')
  })

  it('BT with a layout provider: the mirror', () => {
    const out = render(pairs('BT'), true)
    expect(out).toContain('╭─┴─┴─┴─┴──╮')
    expect(out).not.toMatch(/┃─┬/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(pairs('BT'))).toMatchSnapshot('svg')
  })

  it('TD without a layout provider: the grid keeps its own drawing', () => {
    const out = render(pairs('TD'), false)
    expect(out).not.toContain('╰─┬─┬─┬─┬──╯')
    expect(out).toMatchSnapshot('ascii')
  })

  it('LR with a layout provider: a horizontal flow keeps its own drawing', () => {
    const out = render(pairs('LR'), true)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(pairs('LR'))).toMatchSnapshot('svg')
  })

  it('a labelled pair: a blank cell between a label and the other stroke', () => {
    // Generator seed 56, sample 13. mermaid@12.3.0 draws both edges straight.
    const src = `flowchart TD
  n0("WJbJE")
  n1("49")
  n2("62Hh1a27")
  n3{"H"}
  n4["y9"]
  n5["7d"]
  n0 -.-> n0
  n5 -->|OmDd| n2
  n5 ==>|H| n2
  n4 -->|JtP| n4
`
    const out = render(src, true)
    expect(out).toMatch(/OmDd +┃/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a pair that bends past the middle: each label on its leg out of the source', () => {
    // Generator seed 14, sample 9. mermaid@12.3.0 bends `O` at 0.76 of the gap
    // and `40uECz41` at 0.88, each label above its bend.
    const src = `flowchart TD
  n0("3I75")
  n1("c0a")
  n2{"b1qaMCA"}
  n3["9"]
  n4{"4oyU"}
  n4 -->|9Qk3qq3| n2
  n4 -->|Z8V6kZ0L| n1
  n1 ==>|O| n0
  n2 ---|e8| n0
  n1 ==>|40uECz41| n0
`
    const out = render(src, true)
    const rows = out.split('\n')
    const label = rows.findIndex((r) => r.includes('40uECz41'))
    const firstBend = rows.findIndex((r) => r.includes('┌━'))
    expect(label).toBeGreaterThan(-1)
    expect(label).toBeLessThan(firstBend)
    // `e8`, an edge the layout gives no bend, keeps its row above both.
    expect(rows.findIndex((r) => r.includes('─e8─'))).toBeLessThan(firstBend)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('three edges between one pair: left as they were', () => {
    // Generator seed 50, sample 22: three from `9s71K2i1` to `c6`.
    const src = `flowchart TD
  n0(["c"])
  n1("s6")
  n2(["0D"])
  n3["c6"]
  n4("9s71K2i1")
  n0 ---|z6G9u| n1
  n1 ==> n0
  n4 -.->|z9JC| n3
  n2 ==> n3
  n2 ==>|SzQi6| n3
  n4 --> n3
  n4 ==> n3
`
    const out = render(src, true)
    // Two of the three still leave `9s71K2i1` by its side face.
    expect(out).toMatch(/9s71K2i1 │ +┃/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a provider that bends the pair near the middle: left as it was', () => {
    // The rows of a gap cannot be relied on to put a bend at 0.52 on the side
    // its label is laid out for. The bundled provider bends these two late.
    const src = `flowchart TD
  n0("3I75")
  n1("c0a")
  n2{"b1qaMCA"}
  n3["9"]
  n4{"4oyU"}
  n4 -->|9Qk3qq3| n2
  n4 -->|Z8V6kZ0L| n1
  n1 ==>|O| n0
  n2 ---|e8| n0
  n1 ==>|40uECz41| n0
`
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        return {
          ...hints,
          edges: hints.edges.map((e) =>
            e.from === 'n1' && e.to === 'n0' ? { ...e, bend: 0.52 } : e,
          ),
        }
      },
    })
    let out: string
    try {
      out = renderMermaidASCII(src, { colorMode: 'none' })
    } finally {
      registerAsciiLayout(undefined)
    }
    // The first of the pair keeps its label on its horizontal run; the second
    // keeps its lane.
    expect(out).toMatch(/┌━+O━+/)
    expect(out).toMatchSnapshot('ascii')
  })

  it('a pair that bends on both sides of the middle: left as it was', () => {
    // Generator seed 30, sample 18: `43` and `zsomXS` from `bF4` to `Gb`.
    const src = `flowchart TD
  n0(["0K"])
  n1("bF4")
  n2("qmXw57A2")
  n3(["Gb"])
  n0 ==>|dpzS2S| n2
  n3 ---|zp39x8w| n2
  n3 -->|26g| n0
  n1 ---|43| n3
  n1 -.->|zsomXS| n3
  n1 -->|3fLTU5QS| n2
  n0 ==>|2l1Y| n1
`
    const out = render(src, true)
    // The dotted one still leaves `bF4` by its side face.
    expect(out).toMatch(/bF4 +├┄/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a back edge on the source flow face: left as it was', () => {
    // Generator seed 56, sample 14: `n1 --- n0` ends on the bottom of `Do`.
    const src = `flowchart TD
  n0["Do"]
  n1{"p96pam8"}
  n2("YYI98Vh")
  n0 ---|K3g58dxm| n2
  n0 ---|wp| n0
  n2 ---|VTa| n1
  n0 -.->|2F53b0e| n2
  n2 -->|0z7X6g7n| n2
  n0 ==>|h6h1ab3| n1
  n2 --> n1
  n1 --- n0
`
    const out = render(src, true)
    // The second `n0` to `n2` edge still leaves `Do` by its side face.
    expect(out).toMatch(/│ +├┄/)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a labelled leg in the first grid column: left as it was', () => {
    // Generator seed 22, sample 50: `xbI2o` stands in the first column.
    const src = `flowchart TD
  n0["je0iGbW"]
  n1(["xbI2o"])
  n2["om6"]
  n3{"X6Xqt"}
  n0 -->|758vB8Nf| n1
  n0 ==>|49JvWY3| n3
  n0 ==>|Um| n0
  n1 ==>|02| n3
  n2 -.->|8TU0pT| n3
  n0 -->|bFO| n3
  n0 -->|G| n1
`
    const out = render(src, true)
    expect(out).toContain('G 758vB8Nf')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })
})

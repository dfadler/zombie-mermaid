/**
 * #3269: the strokes between a crowded decision's lower half and the node in
 * its column. mermaid@12.3.0 gives each a port of its own at both ends (on
 * `Decision Self-Loop with Duplicate Edges` in TD: five on the decision, at x
 * 113, 138, 164, 190, 215, and three on `C`, at 209, 242, 275) and no two
 * edges cross. The grid drew four cells under the decision, two strokes on one
 * column and one `┼`.
 *
 * With a layout provider, in a vertical flow, each such stroke now keeps a cell
 * of the decision and takes a cell of the node's face in the same order, and
 * bends once under the decision on a row of its own. A decision of even width
 * grows by a cell so its vertex has a flat cell for the middle stroke. Without a
 * provider, in a horizontal flow, and for a decision with a stroke mermaid
 * bends above the node, nothing changes.
 *
 * The SVG snapshots pin that renderer's output for the same sources: it draws
 * ELK's own ports already, and this change leaves it alone.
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

/** The gallery sample `Decision Self-Loop with Duplicate Edges`, in `dir`. */
const sample = (dir: string): string => `flowchart ${dir}
    n0{"gSQ21Q"}
    n1["C"]
    n2(["OkfK"])
    n3("Q552S")
    n0 --> n0
    n0 --> n2
    n0 --> n2
    n0 --> n1
    n1 -->|000A| n0
    n0 --> n1
`

/** Seed 14 of the generator: a decision of even width, three strokes in three styles. */
const evenWidth = `flowchart TD
  n0("hX1")
  n1["a"]
  n2{"L3ZD5bW1"}
  n3["eb72U0bj"]
  n2 -.-> n0
  n2 ==> n1
  n0 -->|M| n2
  n3 -.->|qKh| n2
`

/** Seed 58 of the generator: mermaid bends the back edge `n4 ==> n0` above `3i6`. */
const bendsAboveNode = `flowchart TD
  n0{"1NqFj"}
  n1(["M"])
  n2["vUSr"]
  n3{"xZA"}
  n4["3i6"]
  n2 -->|8iFs| n2
  n0 ---|EL8917Q| n4
  n0 --> n2
  n0 ---|CUw64RLj| n4
  n3 ==> n1
  n4 ==> n0
  n0 -->|597L| n0
`

/** Seed 18 of the generator: two short labels on a pair of strokes to one node. */
const shortLabels = `flowchart TD
  n0{"9z"}
  n1{"G"}
  n2["sY8ELZQ"]
  n3{"uB7"}
  n4(["mOq2r"])
  n4 -->|6Jr| n3
  n0 ==>|x| n1
  n1 ---|I4| n2
  n1 -.-> n3
  n0 -.->|3SappVb| n0
  n2 -.-> n3
  n1 -->|8P| n2
`

/** Columns of the non-blank cells of `row`. */
const cells = (row: string): number[] =>
  [...row].flatMap((c, x) => (c === ' ' ? [] : [x]))

describe('strokes between a crowded decision and the node in its column (#3269)', () => {
  it('TD with a layout provider: five cells under the decision, three on the node, no crossing', () => {
    const out = render(sample('TD'), true)
    const rows = out.split('\n')
    // The decision's lower half: a stroke each side of the slants and three
    // under them, in mermaid's order: two to `OkfK`, `n0 --> n1`, the back
    // edge arriving, `n0 --> n1`.
    const under = rows.findIndex((r) => r.includes('│╲┬╱│'))
    expect(under).toBeGreaterThan(-1)
    const at = rows[under]!.indexOf('│╲┬╱│')
    expect(rows[under + 1]!.slice(at, at + 5)).toBe('│││▲│')
    // The node's face: `n0 --> n1` arriving, the back edge leaving, `n0 --> n1`
    // arriving, each on a cell of its own.
    const face = rows.findIndex((r) => /┌─+┴─+┐/.test(r))
    const lead = rows[face - 1]!
    const ends = cells(lead)
    expect(ends.map((x) => lead[x])).toEqual(['▼', '│', '▼'])
    expect(rows[face]![ends[1]!]).toBe('┴')
    // Further apart on the node than on the decision, as mermaid has them
    // (33px against 26px), with room for the label on the middle one.
    expect(ends[2]! - ends[0]!).toBeGreaterThan(2)
    // The label is on the back edge's own stroke, a blank cell each side.
    const label = rows.find((r) => r.includes('000A'))!
    const from = label.indexOf('000A')
    expect(from).toBeLessThanOrEqual(ends[1]!)
    expect(from + 3).toBeGreaterThanOrEqual(ends[1]!)
    expect(label[from - 1]).toBe(' ')
    expect(label[from + 4]).toBe(' ')
    expect(out).not.toContain('┼')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(sample('TD'))).toMatchSnapshot('svg')
  })

  it('BT with a layout provider: the mirror, no crossing', () => {
    const out = render(sample('BT'), true)
    expect(out).toContain('│╱┴╲│')
    expect(out).not.toContain('┼')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(sample('BT'))).toMatchSnapshot('svg')
  })

  it('TD without a layout provider: the grid keeps its own drawing', () => {
    const out = render(sample('TD'), false)
    expect(out).not.toContain('│╲┬╱│')
    expect(out).toMatchSnapshot('ascii')
  })

  it('LR with a layout provider: a horizontal flow keeps its own drawing', () => {
    const out = render(sample('LR'), true)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(sample('LR'))).toMatchSnapshot('svg')
  })

  it('a decision of even width grows a cell: three strokes on three cells, each in its own style', () => {
    const out = render(evenWidth, true)
    const rows = out.split('\n')
    // The vertex has a flat cell between the slants.
    const vertex = rows.findIndex((r) => r.includes('╲─╱'))
    expect(vertex).toBeGreaterThan(-1)
    const at = rows[vertex]!.indexOf('╲─╱')
    // mermaid@12.3.0: the dotted edge at x 70, the back edge at 109, the thick
    // one at 147. No two share a stem.
    expect(rows[vertex + 1]!.slice(at, at + 3)).toBe('┆▲┃')
    // The dotted stroke runs straight to `hX1`: dotted in every row, its
    // corner row included.
    const arrow = rows.findIndex((r, y) => y > vertex && r[at] === '▼')
    expect(arrow).toBeGreaterThan(vertex)
    for (let y = vertex + 1; y < arrow; y++)
      expect(rows[y]![at], `row ${y}`).toBe('┆')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(evenWidth)).toMatchSnapshot('svg')
  })

  it('two short labels on a pair: each on its own stroke, clear of the other', () => {
    // mermaid@12.3.0 has the pair 39px apart (x 145 and 184), a label on each.
    const out = render(shortLabels, true)
    const rows = out.split('\n')
    // `8P` is on its own stroke, a blank cell from the stroke of `I4`.
    const row = rows.findIndex((r) => r.includes('8P'))
    expect(rows[row]).toMatch(/│ 8P /)
    const p = rows[row]!.indexOf('8P') + 1
    expect([rows[row - 1]![p], rows[row + 1]![p]]).toEqual(['│', '│'])
    // `I4` is on its own stroke: stroke above and below it.
    const y = rows.findIndex((r) => r.includes('I4'))
    const x = rows[y]!.indexOf('I4')
    expect([rows[y - 1]![x + 1], rows[y + 1]![x + 1]]).toEqual(['│', '│'])
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(shortLabels)).toMatchSnapshot('svg')
  })

  it('ASCII-only output: the straight dotted stroke stays dotted', () => {
    registerAsciiLayout(asciiLayoutProvider)
    let out: string
    try {
      out = renderMermaidASCII(evenWidth, { colorMode: 'none', useAscii: true })
    } finally {
      registerAsciiLayout(undefined)
    }
    const rows = out.split('\n')
    const y = rows.findIndex((r) => /:\^‖/.test(r))
    expect(y).toBeGreaterThan(-1)
    const x = rows[y]!.search(/:\^‖/)
    const arrow = rows.findIndex((r, k) => k > y && r[x] === 'v')
    expect(arrow).toBeGreaterThan(y)
    for (let k = y; k < arrow; k++) expect(rows[k]![x], `row ${k}`).toBe(':')
  })

  it('another edge into the node: its face is not the strokes alone, the grid keeps its drawing', () => {
    // `OkfK --> C` ends on `C`'s top face beside the three strokes.
    const src = `${sample('TD')}    n2 --> n1\n`
    const out = render(src, true)
    expect(out).not.toContain('│╲┬╱│')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a provider that hints only some of the decision edges: no order to follow, no throw', () => {
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        // Index 1 is the second `n0 --> n2`.
        return { ...hints, edges: hints.edges.filter((e) => e.index !== 1) }
      },
    })
    let out: string
    try {
      out = renderMermaidASCII(sample('TD'), { colorMode: 'none' })
    } finally {
      registerAsciiLayout(undefined)
    }
    // Every node is still drawn, and the back edge keeps its label.
    for (const text of ['gSQ21Q', 'OkfK', 'Q552S', '000A'])
      expect(out).toContain(text)
    expect(out).toMatchSnapshot('ascii')
  })

  it('a three-letter label on the right of a pair: a blank cell before the other stroke', () => {
    // The label line's two ends are the Z's second corner and its end: the
    // corner shares its grid cell with the first, on the other run.
    const out = render(shortLabels.replace('|8P|', '|abc|'), true)
    expect(out.split('\n').find((r) => r.includes('abc'))).toMatch(/│ abc/)
  })

  it('more than five edges on the lower half: the decision keeps the grid drawing', () => {
    const src = `flowchart TD
 d{"LongerName"}
 n["C"]
 m["C"]
 d -->|yes| n
 d ==> m
 d -.->|x| n
 d --> n
 n -->|x| d
 d ==> m
 d ==> k["LongerName"]
`
    const out = render(src, true)
    // The return edge's arrowhead touches the decision, and the two labels
    // are on different strokes' rows.
    expect(out).toMatch(/╲╱ *\n +│ ▲/)
    expect(out).not.toContain('yesx')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a stroke mermaid bends above the node: the decision keeps the grid drawing', () => {
    const out = render(bendsAboveNode, true)
    // Not grown, and its strokes are not given cells of the node's face.
    expect(out).toContain('╲╱')
    expect(out).not.toContain('╲─╱')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(bendsAboveNode)).toMatchSnapshot('svg')
  })
})

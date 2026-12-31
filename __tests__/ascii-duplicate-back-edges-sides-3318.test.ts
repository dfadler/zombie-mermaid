/**
 * #3318 (TD/BT seed 45): two duplicate back edges past a node. mermaid@12.3.0
 * draws one round each side of the node between their ends, each label mid-run
 * on its own vertical (`A` at x 17, `Aa` at x 262, both at the node's y 218).
 * With a layout provider the grid drew both up one side into a shared fan-in.
 * ELK's end order on the target's face says which goes round the far side.
 * Without a provider the grid has no such order and its output is unchanged.
 * The SVG snapshots only pin that renderer's output for the same sources: it
 * draws ELK's own routes, one each side already, and this change leaves it alone.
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

const seed45 = (dir: string): string => `flowchart ${dir}
  n0["992Qm"]
  n1("728")
  n2(["zRy"])
  n3["1J48"]
  n2 -->|A| n0
  n1 --> n0
  n1 --> n2
  n0 --> n3
  n3 -->|0| n2
  n2 -->|Aa| n0
`

/** Column and row of the first cell of `text` standing alone (not inside a longer word). */
const at = (out: string, text: string): { x: number; y: number } => {
  const word = /[A-Za-z0-9]/
  const rows = out.split('\n')
  for (const [y, row] of rows.entries()) {
    for (let x = row.indexOf(text); x >= 0; x = row.indexOf(text, x + 1)) {
      const around = (row[x - 1] ?? ' ') + (row[x + text.length] ?? ' ')
      if (!word.test(around)) return { x, y }
    }
  }
  throw new Error(`no ${text} in the output`)
}

/** Left and right border columns and the row span of the box that holds `text`. */
const box = (
  out: string,
  text: string,
): { left: number; right: number; top: number; bottom: number } => {
  const rows = out.split('\n')
  const { x, y } = at(out, text)
  const left = rows[y]!.lastIndexOf('│', x)
  const right = rows[y]!.indexOf('│', x)
  let [top, bottom] = [y, y]
  while (rows[top - 1]?.[left] === '│') top--
  while (rows[bottom + 1]?.[left] === '│') bottom++
  return { left, right, top, bottom }
}

describe('duplicate back edges go round opposite sides of the node between them (#3318)', () => {
  for (const dir of ['TD', 'BT']) {
    it(`${dir} with a layout provider: a label each side of the node, beside it`, () => {
      const out = render(seed45(dir), true)
      const node = box(out, '1J48')
      const [a, aa] = [at(out, 'A'), at(out, 'Aa')]
      expect(a.x).toBeLessThan(node.left)
      expect(aa.x).toBeGreaterThan(node.right)
      for (const label of [a, aa]) {
        expect(label.y).toBeGreaterThanOrEqual(node.top)
        expect(label.y).toBeLessThanOrEqual(node.bottom)
      }
      // Each label replaces a cell of its own vertical: a stroke above and below it.
      const rows = out.split('\n')
      for (const label of [a, aa]) {
        const col = [label.x, label.x + 1].find(
          (x) => rows[label.y - 1]![x] === '│',
        )
        expect(col).toBeDefined()
        expect(rows[label.y + 1]![col!]).toBe('│')
      }
      // Three ends on the face that looks at the node: a stroke each.
      const face = box(out, '992Qm')
      const beside = rows[dir === 'TD' ? face.bottom + 2 : face.top - 2]!
      expect(beside.match(/[▲▼]/g)).toHaveLength(2)
      // The edge under the node keeps its own route out of the node's flow face.
      expect(rows[dir === 'TD' ? node.bottom + 1 : node.top - 1]).toMatch(
        dir === 'TD' ? /└───┬───┘/ : /┌───┴───┐/,
      )
      // The far-side route bends beside its source, past the run of `0`
      // (mermaid@12.3.0: `A` at y 346, `0` at y 326, the source's face at 366),
      // so `0` no longer crosses it.
      const run = rows.findIndex((r) =>
        (dir === 'TD' ? /^ └─+┐/ : /^ ┌─+┘/).test(r),
      )
      const zero = at(out, '0').y
      expect(run).toBeGreaterThan(-1)
      expect(Math.sign(run - zero)).toBe(dir === 'TD' ? 1 : -1)
      expect(Math.abs(run - zero)).toBeGreaterThan(1)
      // Four ends on the source's face, each on a cell of its own, in
      // mermaid@12.3.0's order (x 139, 170, 200, 231): `A` leaving, `0`
      // arriving, `Aa` leaving, the fan-out's `n1 --> n2` arriving. The box
      // grew to hold them two cells apart, so `0` no longer crosses the stem of
      // `Aa` either: no `┼` is left.
      const edge = rows.findIndex((r) =>
        (dir === 'TD' ? /╭.*┴.*┴.*╮/ : /╰.*┬.*┬.*╯/).test(r),
      )
      const border = rows[edge]!
      const before = rows[dir === 'TD' ? edge - 1 : edge + 1]!
      const ends = [...before].flatMap((c, x) => (c === ' ' ? [] : [x]))
      expect(ends).toHaveLength(4)
      expect(ends.map((x, i) => x - ends[0]! - 2 * i)).toEqual([0, 0, 0, 0])
      expect(ends.map((x) => before[x])).toEqual(
        dir === 'TD' ? ['│', '▼', '│', '▼'] : ['│', '▲', '│', '▲'],
      )
      expect(ends.map((x) => border[x])).toEqual(
        dir === 'TD' ? ['┴', '─', '┴', '─'] : ['┬', '─', '┬', '─'],
      )
      expect(out).not.toContain('┼')
      expect(out).toMatchSnapshot('ascii')
      expect(renderMermaidSVG(seed45(dir))).toMatchSnapshot('svg')
    })
  }

  it('TD without a layout provider: unchanged', () => {
    expect(render(seed45('TD'), false)).toMatchSnapshot('ascii')
  })

  it('mirrored (the source left of the target): the far side is the right', () => {
    // mermaid@12.3.0: `Aa` at x 110 left of `n3` (259), `A` at x 380 right of it.
    const src = `flowchart TD
  n2 -->|Aa| n0
  n0 --> n3
  n1 --> n0
  X --> n0
  n1 --> n2
  n3 -->|0| n2
  X --> n0
  n2 -->|A| n0
`
    const out = render(src, true)
    const node = box(out, 'n3')
    expect(at(out, 'Aa').x).toBeLessThan(node.left)
    expect(at(out, 'A').x).toBeGreaterThan(node.right)
    // mermaid@12.3.0: the far-side run at y 340, under the run of `0` at 320.
    const far = out.split('\n').findIndex((r) => /┌─+┘ *$/.test(r))
    expect(far).toBeGreaterThan(at(out, '0').y + 1)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('two nodes under the target: each label on its own long vertical', () => {
    // mermaid@12.3.0: `Aa` at (21, 232) left of `X` (146, 232), `A` at (459, 232).
    const src = `flowchart TD
  n1 --> n0
  n2 -->|Aa| n0
  n1 --> n2
  n0 --> X
  n0 --> n3
  n3 -->|0| n2
  X --> n0
  n2 -->|A| n0
`
    const out = render(src, true)
    const node = box(out, 'X')
    const [a, aa] = [at(out, 'A'), at(out, 'Aa')]
    expect(aa.x).toBeLessThan(node.left)
    expect(a.x).toBeGreaterThan(node.right)
    for (const label of [a, aa]) {
      expect(label.y).toBeGreaterThanOrEqual(node.top)
      expect(label.y).toBeLessThanOrEqual(node.bottom)
    }
    // mermaid@12.3.0: the far-side run at y 360, under the run of `A` at 340.
    // (`0` is a straight stroke here now it has a cell of its own on the face.)
    const rows = out.split('\n')
    const far = rows.findIndex((r) => /^ +└─+┐/.test(r))
    const near = rows.findIndex((r) => /└─+┬/.test(r))
    expect(near).toBeGreaterThan(-1)
    expect(far).toBeGreaterThan(near)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('a provider that hints only one of the pair: no far-side route, both labels drawn', () => {
    // The bundled provider hints every edge; a custom one need not.
    registerAsciiLayout({
      graph: (g) => {
        const hints = asciiLayoutProvider.graph!(g)!
        // Index 5 is `n2 -->|Aa| n0`, the second of the pair.
        return { ...hints, edges: hints.edges.filter((e) => e.index !== 5) }
      },
    })
    let out: string
    try {
      out = renderMermaidASCII(seed45('TD'), { colorMode: 'none' })
    } finally {
      registerAsciiLayout(undefined)
    }
    const node = box(out, '1J48')
    // Neither goes round the node's left: `A` keeps the hinted route up its right.
    expect(at(out, 'A').x).toBeGreaterThan(node.left)
    expect(at(out, 'Aa').x).toBeGreaterThan(node.right)
  })

  it('a node in the far column: both keep the hinted route', () => {
    const src = `flowchart TD
  n2 -->|Aa| n0
  n0 --> n3
  n1 --> n0
  n3 --> X
  n3 -->|0| n2
  n1 --> n2
  n2 -->|A| n0
`
    const out = render(src, true)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('two duplicates ELK ends on the far side: both keep the hinted route', () => {
    const src = `flowchart TD
  T --> X
  X --> B
  B --> T
  T --> M
  X --> B
  B -->|q| T
  B -->|p| T
`
    const out = render(src, true)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })
})

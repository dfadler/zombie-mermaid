/**
 * #3372: the target of a top-to-bottom cluster-exit fan.
 *
 * mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`) centres the target on the
 * siblings' entries, not under the cluster: with another exit of the cluster on
 * one side the siblings' ports lie off the frame's middle, and `T` goes with
 * them. `Five`: `a` at x 113, `T` at x 88 with entries 44 to 132; `Six`: 119 and
 * 88; `Nine`: 133 and 113. `No Other Exit` has `T` under `a` (both 112).
 *
 * The grid drew `T` in the cluster's column, two columns (Five, Six) or one
 * (Nine) off its entries' middle. Its box is now drawn that many columns off its
 * grid cell (`AsciiNode.drawOffset`) and every other stroke end at it moves
 * along. Without a provider there are no hints and no fan (the `ascii-grid`
 * snapshots in ascii-cluster-exit-siblings-faces-2913 are unchanged). The SVG and
 * ASCII snapshots of the gallery fans are in ascii-cluster-fan-2886.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import {
  followOffsets,
  makeRoomFor,
} from '../packages/ascii-renderer/src/cluster-fans.ts'
import type { AsciiLayoutHints } from '../packages/ascii-renderer/src/layout-hints.ts'
import type {
  AsciiGraph,
  AsciiNode,
} from '../packages/ascii-renderer/src/types.ts'
import { samples } from '../samples/samples-data.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const withHints = <T>(run: () => T): T => {
  registerAsciiLayout(asciiLayoutProvider)
  try {
    return run()
  } finally {
    registerAsciiLayout(undefined)
  }
}

const sample = (name: string, dir: string): string =>
  samples
    .find((s) => s.title.includes(name))!
    .source.replace(/^(\s*flowchart)\s+\w+/, `$1 ${dir}`)

const draw = (src: string): string[] =>
  withHints(() => renderMermaidASCII(src, { colorMode: 'none' }).split('\n'))

/** The columns of `T`'s box, and of the arrowheads on the row against its flow-side border. */
const target = (
  lines: string[],
  dir: string,
): { box: [number, number]; heads: number[] } => {
  const row = lines.findIndex((l) => /│ +T +│/.test(l))
  const from = lines[row]!.search(/│ +T +│/)
  const to = from + lines[row]!.match(/│ +T +│/)![0].length - 1
  const [head, step] = dir === 'TD' ? ['▼', -1] : ['▲', 1]
  let at = row
  while (!lines[at]!.includes(head)) at += step
  const heads = [...lines[at]!]
    .map((c, x) => (c === head && x > from && x < to ? x : -1))
    .filter((x) => x >= 0)
  return { box: [from, to], heads }
}

const middle = (list: number[]): number =>
  (Math.min(...list) + Math.max(...list)) / 2

const WITH_EDGES = `
  T --> V
  W --> T`

describe("a top-to-bottom fan's target is centred on its entries (#3372)", () => {
  for (const dir of ['TD', 'BT'] as const) {
    for (const [name, siblings] of [
      ['Five Cluster Exit', 5],
      ['Six Cluster Exit', 6],
      ['Nine Cluster Exit', 9],
    ] as const) {
      it(`${name} ${dir}: the box's middle is the entries' middle`, () => {
        const { box, heads } = target(draw(sample(name, dir)), dir)
        expect(heads).toHaveLength(siblings)
        // Main: two columns off (Five, Six), one (Nine).
        expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
      })
    }

    it(`No Other Exit ${dir}: the target stays under the cluster, as mermaid has it`, () => {
      const lines = draw(sample('No Other Exit', dir))
      const { box } = target(lines, dir)
      // Under the cluster's member (real: `a` and `T` both at x 112).
      const member = lines.find((l) => /│ +a +│/.test(l))!
      const from = member.search(/│ +a +│/)
      const to = from + member.match(/│ +a +│/)![0].length - 1
      expect(middle(box)).toBe(middle([from, to]))
    })
  }

  it('the other strokes at the target move with its box', () => {
    const lines = draw(sample('Five Cluster Exit', 'TD') + WITH_EDGES)
    const { box, heads } = target(lines, 'TD')
    // The five siblings and `W --> T`, each inside the box.
    expect(heads).toHaveLength(6)
    // `T --> V` leaves the bottom border at the box's middle.
    const bottom = lines.find(
      (l, i) => i > 0 && /│ +T +│/.test(lines[i - 2] ?? '') && l.includes('┬'),
    )!
    expect(bottom.indexOf('┬')).toBe(middle(box))
    // And the stroke runs on from that cell.
    const below = lines[lines.indexOf(bottom) + 1]!
    expect(below[middle(box)]).toBe('│')
  })

  it("a label on the target's own exit stays on its stroke", () => {
    const lines = draw(sample('Five Cluster Exit', 'TD') + '\n  T -->|x| V')
    const row = lines.findIndex((l) => /^ *x *$/.test(l))
    expect(row).toBeGreaterThan(0)
    expect(lines[row - 1]![lines[row]!.indexOf('x')]).toBe('│')
  })
})

// The limits #3382 left on #3372, lifted. Real positions (mermaid@12.3.0, x of
// `a` and of `T`): seven siblings and two other exits 132 and 88; Five with
// `T --> V` and `T --> W` 201 and 184; Five into a framed `T` 129 and 112; Five
// with `T --> V` has `V` at `T`'s x (88).
describe("a top-to-bottom fan's target: the limits of #3382 lifted (#3372)", () => {
  const cluster = (dir: string, edges: string): string =>
    `flowchart ${dir}\n  subgraph S [Cluster]\n    a\n  end\n${edges}`
  const siblings = (n: number): string =>
    Array.from({ length: n }, (_, i) => `  S -->|${i + 1}| T`).join('\n')
  const five = (dir: string): string => sample('Five Cluster Exit', dir)
  const BOX = { T: /│ +T +│/, V: /│ +V +│/ }
  const boxOf = (lines: string[], name: 'T' | 'V'): [number, number] => {
    const re = BOX[name]
    const row = lines.find((l) => re.test(l))!
    const from = row.search(re)
    return [from, from + row.match(re)![0].length - 1]
  }

  for (const dir of ['TD', 'BT'] as const) {
    it(`${dir}: more than two columns: the box is centred and the canvas has room for it`, () => {
      const lines = draw(
        cluster(dir, `${siblings(7)}\n  S -->|o1| U\n  S -->|o2| V`),
      )
      const { box, heads } = target(lines, dir)
      expect(heads).toHaveLength(7)
      // Main: one column off, held at the canvas edge.
      expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
      expect(box[0]).toBeGreaterThanOrEqual(0)
    })

    it(`${dir}: a target whose own exits share a trunk is centred, the trunk on its middle`, () => {
      const lines = draw(`${five(dir)}\n  T --> V\n  T --> W`)
      const { box, heads } = target(lines, dir)
      // Main: a column and a half off (the bundle kept it on its grid cell).
      expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
      const tee = dir === 'TD' ? '┬' : '┴'
      const border = lines.find(
        (l) =>
          l.includes(tee) &&
          /[└┌]─+[┬┴]─+[┘┐]/.test(l) &&
          l.search(/[└┌]/) === box[0],
      )!
      expect(border.indexOf(tee)).toBe(middle(box))
      // The junction under it, in the same column.
      const junction = dir === 'TD' ? '┴' : '┬'
      expect(lines.some((l) => l[middle(box)] === junction)).toBe(true)
    })

    it(`${dir}: a target inside a frame: the fan is planned, its steps above the frame`, () => {
      const lines = draw(
        cluster(
          dir,
          `  subgraph X [Box]\n    T\n  end\n  Start --> S\n${siblings(5)}\n  S -->|other| U`,
        ),
      )
      // Six ports on the cluster's wall; main shared one stub.
      expect(
        Math.max(...lines.map((l) => (l.match(/[┬┴]/g) ?? []).length)),
      ).toBe(6)
      expect(lines.join('')).not.toMatch(/[├┤]/)
      // No step is drawn on the frame's title row.
      expect(lines.find((l) => l.includes('Box'))).toMatch(
        /^│[ │]*Box[ │]*│ *$/,
      )
      const { box, heads } = target(lines, dir)
      expect(heads).toHaveLength(5)
      expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
      // Each stroke crosses the frame's wall in its arrowhead's column: its
      // last step lies outside the frame.
      const wall = lines.find((l) => (l.match(/┼/g) ?? []).length === 5)!
      expect([...wall].flatMap((c, x) => (c === '┼' ? [x] : []))).toEqual(heads)
    })

    it(`${dir}: the node straight below the target moves with it`, () => {
      const lines = draw(`${five(dir)}\n  T --> V`)
      // Real: `V` at `T`'s x. Main: `V` two columns right of `T`.
      expect(boxOf(lines, 'V')).toEqual(boxOf(lines, 'T'))
      const at = middle(boxOf(lines, 'T'))
      expect(lines.some((l) => l[at] === (dir === 'TD' ? '▼' : '▲'))).toBe(true)
    })

    it(`${dir}: a node joined straight below an offset target follows it though the layout has it elsewhere`, () => {
      // Real: `V` 22 px left of `T`; the grid has them in one column.
      const lines = draw(
        cluster(dir, `${siblings(3)}\n  S --> U\n  T --> U\n  T --> V`),
      )
      expect(boxOf(lines, 'V')).toEqual(boxOf(lines, 'T'))
    })
  }

  it('a target inside two frames: the steps lie above the outer one', () => {
    const lines = draw(
      cluster(
        'TD',
        `  subgraph X [Outer]\n    subgraph Y [Inner]\n      T\n    end\n  end\n  Start --> S\n${siblings(5)}\n  S -->|other| U`,
      ),
    )
    const { heads } = target(lines, 'TD')
    expect(heads).toHaveLength(5)
    // The first wall the strokes cross is the outer frame's, in their arrowheads' columns.
    const wall = lines.find((l) => (l.match(/┼/g) ?? []).length === 5)!
    expect([...wall].flatMap((c, x) => (c === '┼' ? [x] : []))).toEqual(heads)
    expect(lines.indexOf(wall)).toBeLessThan(
      lines.findIndex((l) => l.includes('Outer')),
    )
  })

  it('a framed node below the target moves with it, and its frame with the node', () => {
    const lines = draw(
      `${five('TD')}\n  subgraph Y [Below]\n    V\n  end\n  T --> V`,
    )
    // Real: `V` at `T`'s x (112). Main: `V` two columns right of `T`.
    expect(boxOf(lines, 'V')).toEqual(boxOf(lines, 'T'))
    // The frame keeps its two cells either side of its member.
    const [from, to] = boxOf(lines, 'V')
    const row = lines.find((l) => /│ +V +│/.test(l))!
    expect(row[from - 2]).toBe('│')
    expect(row[to + 2]).toBe('│')
  })

  it('a stroke routed beside the target: the gutter grows, the box is centred and clear of it', () => {
    // Seven siblings and two other exits move `T` three columns left; the back
    // edge `T --> Start` runs down the gutter on that side.
    const lines = draw(
      cluster(
        'TD',
        `  Start --> S\n${siblings(7)}\n  S -->|o1| U\n  S -->|o2| V\n  T --> Start`,
      ),
    )
    const row = lines.find((l) => /│ +T +│/.test(l))!
    // A clear cell between the stroke and the box.
    expect(row).toMatch(/│ │ +T +│/)
    expect(row).not.toMatch(/││/)
    // And the box centred in full: the gutter grew to make the room.
    const { box, heads } = target(lines, 'TD')
    expect(heads).toHaveLength(7)
    expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
  })

  it('a target with a self-loop is centred and its hook moves with it', () => {
    const lines = draw(
      cluster('TD', `${siblings(3)}\n  S --> U\n  T --> U\n  T --> T`),
    )
    const { box, heads } = target(lines, 'TD')
    expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
    const text = lines.join('\n')
    expect(text).toMatch(/┌─+┤ +│/)
    expect(text).toMatch(/└─+►│/)
    // The hook starts on the canvas: room was added at the left edge.
    expect(lines.every((l) => !/^[─►]/.test(l))).toBe(true)
  })

  it('two self-loops on a moved target: both hooks are whole and on the canvas', () => {
    const lines = draw(
      cluster(
        'TD',
        `${siblings(3)}\n  S --> U\n  T --> U\n  T --> T\n  T --> T`,
      ),
    )
    expect(
      lines.filter((l) => /[└┌]─*[►◄]│/.test(l) || /─►│/.test(l)),
    ).toHaveLength(2)
    expect(lines.every((l) => !/^[─►]/.test(l))).toBe(true)
  })

  it('a stroke shifted to its own port still moves with its node: labels stay on their strokes', () => {
    const lines = draw(`${five('TD')}\n  T -->|x| V\n  T -->|y| V`)
    // Both labels on one row, each with its stroke above and below it.
    const row = lines.findIndex((l) => /^ *x y *$/.test(l))
    expect(row).toBeGreaterThan(0)
    for (const at of [lines[row]!.indexOf('x'), lines[row]!.indexOf('y')]) {
      expect(lines[row - 1]![at]).toBe('│')
      expect(lines[row + 1]![at]).toBe('│')
    }
  })

  it('a gap column nothing stands in has no width: the graph renders', () => {
    const src = `flowchart TD
subgraph C
  a
end
subgraph D
  b
end
${Array.from({ length: 7 }, (_, i) => `C -->|${i + 1}| T`).join('\n')}
C -->|p| P
D --> R
${Array.from({ length: 4 }, (_, i) => `D -->|${i + 1}| T2`).join('\n')}
D --> Q
V --> T`
    // A TypeError before: the offset was NaN.
    expect(draw(src).join('\n')).toContain('T2')
  })

  it('makeRoomFor: the gutter grows until the box keeps two cells from the node beside it', () => {
    const node = (name: string, x: number, y: number): AsciiNode =>
      ({ name, gridCoord: { x, y } }) as AsciiNode
    const t = node('T', 4, 4)
    const left = node('L', 0, 4)
    const setup = (): AsciiGraph =>
      ({
        nodes: [t, left, node('Above', 0, 0)],
        // The gap column between `L` and `T` is five cells.
        columnWidth: new Map([[3, 5]]),
      }) as unknown as AsciiGraph
    const after = (want: number, graph = setup()): (number | undefined)[] => {
      makeRoomFor(graph, t, want)
      return [graph.columnWidth.get(3), graph.columnWidth.get(7)]
    }
    // Six cells left need eight between the boxes: three more.
    expect(after(-6)).toEqual([8, undefined])
    // Two fit as it is.
    expect(after(-2)).toEqual([5, undefined])
    // Nothing on the right, and `Above` is not in its rows: nothing grows.
    expect(after(6)).toEqual([5, undefined])
    expect(after(0)).toEqual([5, undefined])
    // A neighbour already moved two cells this way needs that much more.
    left.drawOffset = 2
    expect(after(-6)).toEqual([10, undefined])
    delete left.drawOffset
    // A column with no width entry counts as empty.
    const bare = setup()
    bare.columnWidth.clear()
    expect(after(-6, bare)).toEqual([8, undefined])
    // On the right the gutter past the box grows.
    const right = setup()
    right.nodes[1] = node('R', 8, 4)
    right.columnWidth.set(7, 5)
    expect(after(6, right)).toEqual([5, 8])
  })

  it("followOffsets: only a node on the target's line or joined to it, with room made beside it", () => {
    const node = (name: string, x: number, y: number): AsciiNode =>
      ({ name, gridCoord: { x, y } }) as AsciiNode
    const t = { ...node('T', 4, 4), drawOffset: -4 }
    const [on, off, held, beside] = [
      node('On', 4, 8),
      node('Off', 4, 12),
      node('Held', 4, 16),
      node('Beside', 0, 16),
    ]
    const graph = {
      nodes: [t, on, off, held, beside],
      edges: [],
      subgraphs: [],
      columnWidth: new Map([[3, 5]]),
    } as unknown as AsciiGraph
    const hint = (cross: number) => ({ layer: 0, order: 0, cross, size: 48 })
    const hints = {
      nodes: new Map([
        ['T', hint(88)],
        ['On', hint(88)],
        // 40 px off the target's line, and no edge joins it.
        ['Off', hint(128)],
        // On the line; a node beside it leaves room for three of the four cells.
        ['Held', hint(88)],
        ['Beside', hint(0)],
      ]),
      edges: [],
    } as unknown as AsciiLayoutHints
    followOffsets(graph, hints)
    expect(on.drawOffset).toBe(-4)
    expect(off.drawOffset).toBeUndefined()
    // All four cells: the gutter beside it grew by the one that was missing.
    expect(held.drawOffset).toBe(-4)
    expect(graph.columnWidth.get(3)).toBe(6)
    // No hints: nothing follows.
    followOffsets({ ...graph, nodes: [t, node('On2', 4, 8)] } as AsciiGraph)
  })

  it('a labelled self-loop on a moved target is whole, its label on the canvas', () => {
    const lines = draw(
      cluster('TD', `${siblings(3)}\n  S --> U\n  T --> U\n  T -->|again| T`),
    )
    expect(lines.some((l) => l.includes('again'))).toBe(true)
    expect(lines.some((l) => /─►│/.test(l))).toBe(true)
    expect(lines.every((l) => !/^[─►]/.test(l))).toBe(true)
  })
})

/**
 * #3256: no edge runs through a node. The shrunk property counterexample (seeds
 * 1 and 7): `n0 -.-> n2` has no clear route once the dotted/solid conflict cells
 * are blocked, and the fallback L ran back along the source's own face (LR/RL:
 * over its border; TD/BT: through its text row). Every node's text must stay
 * and its box must keep its border. Both with and without a layout provider.
 * (SVG has no analogue: this is the grid's own fallback route.)
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import { convertToAsciiGraph } from '../packages/ascii-renderer/src/converter.ts'
import { createMapping } from '../packages/ascii-renderer/src/grid.ts'
import { portShifts } from '../packages/ascii-renderer/src/port-offsets.ts'
import type { Direction } from '../packages/ascii-renderer/src/types.ts'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const source = (dir: string): string => `flowchart ${dir}
  n0("Sk6Wy0PP")
  n1["w44D8"]
  n2("t7G3g")
  n3(["020"])
  n2 -->|6| n0
  n2 --> n3
  n1 --> n3
  n1 --> n2
  n0 -.-> n2
`

const draw = (dir: string, hints: boolean): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source(dir), { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

describe('an edge never runs through a node (#3256)', () => {
  for (const hints of [false, true]) {
    for (const dir of ['TD', 'LR', 'RL', 'BT']) {
      it(`${dir} ${hints ? 'with' : 'without'} a layout provider`, () => {
        const text = draw(dir, hints)
        for (const t of ['Sk6Wy0PP', 'w44D8', 't7G3g', '020']) {
          expect(text).toContain(t)
        }
        // The source's box keeps its border: no dotted stroke along its top or
        // bottom row (a face cell may hold a junction, never a stroke run).
        const rows = text.split('\n')
        const y = rows.findIndex((r) => r.includes('Sk6Wy0PP'))
        const x = rows[y]!.indexOf('Sk6Wy0PP')
        const box = (row: string): string => {
          const l = Math.max(...[...'╭┌'].map((c) => row.lastIndexOf(c, x)))
          const r = Math.min(
            ...[...'╮┐'].map((c) => {
              const i = row.indexOf(c, x)
              return i < 0 ? Infinity : i
            }),
          )
          return row.slice(l, r + 1)
        }
        expect(box(rows[y - 2]!)).not.toContain('┄')
        expect(box(rows[y - 2]!)).toContain('─')
        expect(
          rows[y + 2]!.slice(
            box(rows[y - 2]!).length > 0
              ? rows[y - 2]!.indexOf(box(rows[y - 2]!))
              : 0,
            rows[y - 2]!.indexOf(box(rows[y - 2]!)) + box(rows[y - 2]!).length,
          ),
        ).not.toContain('┄')
      })
    }
  }
})

// mermaid@12.3.0 draws the dotted `n0 -.-> n2` between the same two flow faces as
// its solid partner `n2 -->|6| n0`: TD n0's top into n2's bottom, LR n0's left
// face into n2's right face, each on a port of its own.
describe('the dotted back edge of a mixed-style pair (#3256)', () => {
  const grid = (dir: 'TD' | 'LR' | 'RL' | 'BT') => {
    const g = convertToAsciiGraph(parseMermaid(source(dir)), {
      useAscii: false,
      paddingX: 5,
      paddingY: 5,
      boxBorderPadding: 1,
      // RL and BT are laid out as LR and TD and mirrored when drawn.
      graphDirection: dir === 'RL' ? 'LR' : dir === 'BT' ? 'TD' : dir,
    })
    createMapping(g)
    return g
  }
  const faces = {
    TD: 'Up>Down',
    BT: 'Up>Down',
    LR: 'Left>Right',
    RL: 'Left>Right',
  }
  const name = (d: Direction): string =>
    ({ '1,0': 'Up', '1,2': 'Down', '0,1': 'Left', '2,1': 'Right' })[
      `${d.x},${d.y}`
    ]!
  for (const dir of ['TD', 'LR', 'RL', 'BT'] as const) {
    it(`${dir}: leaves and enters by the flow faces`, () => {
      const e = grid(dir).edges.find(
        (x) => x.from.name === 'n0' && x.to.name === 'n2',
      )!
      expect(`${name(e.startDir)}>${name(e.endDir)}`).toBe(faces[dir])
    })
  }
  for (const dir of ['LR', 'RL'] as const) {
    it(`${dir}: its arrival does not share a row with n2's own stroke to n3`, () => {
      const g = grid(dir)
      const shifts = portShifts(g)
      const back = g.edges.find(
        (x) => x.from.name === 'n0' && x.to.name === 'n2',
      )!
      const out = g.edges.find(
        (x) => x.from.name === 'n2' && x.to.name === 'n3',
      )!
      expect(shifts.get(back)?.end).not.toBe(shifts.get(out)?.start)
    })
  }
})

// A skip edge (`n1 --> n3` over `n2`) keeps the straight column and the skipped
// node steps aside, as mermaid@12.3.0 draws it, even with a reciprocal pair on
// the skipped node (a back edge no longer keeps the old layout).
describe('a skip edge keeps its column when the skipped node has a reciprocal pair (#3256)', () => {
  const grid = (dir: 'TD' | 'LR') => {
    const g = convertToAsciiGraph(parseMermaid(source(dir)), {
      useAscii: false,
      paddingX: 5,
      paddingY: 5,
      boxBorderPadding: 1,
      graphDirection: dir,
    })
    createMapping(g)
    return g
  }
  const at = (g: ReturnType<typeof grid>, n: string) =>
    g.nodes.find((x) => x.name === n)!.gridCoord!
  it('TD: n2 steps right, n1 and n3 stay in one column', () => {
    const g = grid('TD')
    expect(at(g, 'n1').x).toBe(at(g, 'n3').x)
    expect(at(g, 'n2').x).toBeGreaterThan(at(g, 'n1').x)
  })
  it('LR: the arrival of the dotted edge is below n2 --> n3 on the right face', () => {
    const g = grid('LR')
    const shifts = portShifts(g)
    const out = g.edges.find((e) => e.from.name === 'n2' && e.to.name === 'n3')!
    const back = g.edges.find(
      (e) => e.from.name === 'n0' && e.to.name === 'n2',
    )!
    // The n2 --> n3 stroke takes the upper row, the dotted arrival the lower, as mermaid orders them.
    expect(shifts.get(out)?.start ?? 0).toBeLessThan(shifts.get(back)?.end ?? 0)
  })
  it('TD: the dotted arrival is right of the stem of n2 --> n3, so they do not cross', () => {
    const g = grid('TD')
    const shifts = portShifts(g)
    const out = g.edges.find((e) => e.from.name === 'n2' && e.to.name === 'n3')!
    const back = g.edges.find(
      (e) => e.from.name === 'n0' && e.to.name === 'n2',
    )!
    // The n2 --> n3 stroke bends left, so it takes the left port; the dotted edge comes from the right.
    expect(shifts.get(out)?.start ?? 0).toBeLessThan(shifts.get(back)?.end ?? 0)
  })
  it('LR: n2 steps below, n1 and n3 stay on one row', () => {
    const g = grid('LR')
    expect(at(g, 'n1').y).toBe(at(g, 'n3').y)
    expect(at(g, 'n2').y).toBeGreaterThan(at(g, 'n1').y)
  })
})

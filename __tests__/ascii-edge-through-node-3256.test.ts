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

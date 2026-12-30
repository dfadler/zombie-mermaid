/**
 * #3361 (provider, horizontal flows): the label of an edge that spans layers
 * sits over the middle layer (#3317), but a label wider than that layer's node
 * column stayed centred on its run. mermaid@12.3.0 centres it on the layer all
 * the same: `A --> B --> C --> D` plus `A -->|a longer label| D` has the label
 * at x 276, the x of `B` (headless, `scripts/lib/real-mermaid.ts`).
 *
 * The label line is the stretch across the node's columns and the text reaches
 * into the gap column on each side; those gaps are widened, never the node's
 * own column. Without a provider there is no hint and nothing changes. SVG has
 * no analogue (its label positions are ELK's own); its snapshot pins the pair.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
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

/** Twice the centre column of `text` on its row (doubled, so a half cell stays whole). */
const centre2 = (rows: string[], text: string): number => {
  const row = rows.find((r) => r.includes(text))!
  return 2 * row.indexOf(text) + text.length - 1
}

/** Twice the centre column of the box that holds node `id`, and its width, read off its top border. */
const box = (
  rows: string[],
  id: string,
): { centre2: number; width: number } => {
  const mid = rows.findIndex((r) => r.includes(` ${id} `))
  const at = rows[mid]!.indexOf(` ${id} `) + 1
  const top = rows.findLast((r, i) => i < mid && r[at] === '─')!
  const left = top.lastIndexOf('┌', at)
  const right = top.indexOf('┐', at)
  return { centre2: left + right, width: right - left + 1 }
}

/** The strokes of the straight edge between two neighbours on the row that holds both. */
const between = (rows: string[], a: string, b: string): string => {
  const row = rows.find((r) => r.includes(` ${a} `) && r.includes(` ${b} `))!
  const [lo, hi] = [row.indexOf(` ${a} `), row.indexOf(` ${b} `)].sort(
    (x, y) => x - y,
  )
  return row.slice(lo + 4, hi - 1)
}

const LABEL = 'a longer label'
/** `label` spans the `n` layers of a chain. */
const chain = (dir: string, n: number, label = LABEL): string => {
  const ids = ['A', ...'BCDE'.slice(0, n), 'Z']
  return `flowchart ${dir}\n  ${ids.join(' --> ')}\n  A -->|${label}| Z\n`
}

describe('a label wider than its layer is centred on the layer (#3361)', () => {
  for (const dir of ['LR', 'RL']) {
    // mermaid@12.3.0: the label at x 276 (LR) and 468 (RL), the x of `B`.
    it(`${dir}: \`${LABEL}\` is centred on \`B\`, on its own stroke`, () => {
      const rows = draw(chain(dir, 2), true)
      expect(
        Math.abs(centre2(rows, LABEL) - box(rows, 'B').centre2),
      ).toBeLessThanOrEqual(1)
      // A stroke cell each side, the label drawn once.
      expect(rows.find((r) => r.includes(LABEL))).toContain(`─${LABEL}─`)
      expect(rows.join('\n').split(LABEL)).toHaveLength(2)
    })

    it(`${dir}: the gaps beside \`B\` take the text; no box is widened`, () => {
      const rows = draw(chain(dir, 2), true)
      for (const id of ['A', 'B', 'C', 'Z']) expect(box(rows, id).width).toBe(5)
      // `B` to `C` is not the label's gap any more: 6 cells, as wide as the
      // gap on `B`'s other side, not the 16 the label needed there.
      expect(between(rows, 'B', 'C')).toHaveLength(6)
    })

    it(`${dir}: three layers between, centred on the second`, () => {
      const rows = draw(chain(dir, 3), true)
      expect(
        Math.abs(centre2(rows, LABEL) - box(rows, 'C').centre2),
      ).toBeLessThanOrEqual(1)
    })
  }

  // The run of `4Rh0XB7A` under `x` ends on a corner in the gap column on each
  // side of `x`; where in the column the corner is drawn is not known when the
  // label line is chosen, so the label stays centred between the corners.
  it('a run that ends in the gap beside the layer keeps its label clear of the corner', () => {
    const rows = draw(
      `flowchart LR
  n0("x")
  n1("X8E7yCY2")
  n2{"2j"}
  n3("JH8tti7")
  n1 ---|MHc| n2
  n3 -.->|HRxmI| n2
  n3 ==>|MEN30| n3
  n2 -->|4Rh0XB7A| n3
  n1 --> n1
  n0 -.->|0E984Ie| n3
  n2 ==>|71A1| n0
`,
      true,
    )
    expect(rows.find((r) => r.includes('4Rh0XB7A'))).toContain('─4Rh0XB7A─')
  })

  it('a label that fits the layer widens no gap', () => {
    const rows = draw(chain('LR', 2, 'lab'), true)
    expect(Math.abs(centre2(rows, 'lab') - box(rows, 'B').centre2)).toBe(0)
    expect(between(rows, 'B', 'C')).toHaveLength(5)
  })

  // Unchanged from #3317: a label that fits its layer's column takes the
  // stretch across it, and the gap its run's middle falls in is still widened
  // for it (12 cells here), which mermaid@12.3.0 does not do.
  it('a label that fits a wide node keeps the placement of #3317', () => {
    const rows = draw(
      'flowchart LR\n  A --> B[a much wider node here] --> C --> Z\n  A -->|longer lab| Z\n',
      true,
    )
    expect(
      Math.abs(
        centre2(rows, 'longer lab') -
          box(rows, 'a much wider node here').centre2,
      ),
      // Both widths are even: the label has no middle cell.
    ).toBeLessThanOrEqual(2)
    expect(/here ├(─+)►│ C/.exec(rows.join('\n'))![1]).toHaveLength(11)
  })

  it('a vertical flow keeps its label beside the stroke', () => {
    const rows = draw(chain('TD', 2), true)
    expect(rows.join('\n').split(LABEL)).toHaveLength(2)
    expect(rows.find((r) => r.includes(LABEL))).not.toMatch(/[─━]a longer/)
  })

  it('without a provider nothing moves: the label is centred on its run', () => {
    const rows = draw(chain('LR', 2), false)
    expect(rows.join('\n').split(LABEL)).toHaveLength(2)
    const [before, after] = rows.find((r) => r.includes(LABEL))!.split(LABEL)
    const strokes = (part: string): number => part.split('─').length - 1
    expect(Math.abs(strokes(before!) - strokes(after!))).toBeLessThanOrEqual(2)
  })
})

describe('snapshots: both renderers (#3361)', () => {
  for (const dir of ['LR', 'RL']) {
    it(`${dir} ASCII with a layout provider`, () => {
      expect(draw(chain(dir, 2), true).join('\n')).toMatchSnapshot()
    })
    it(`${dir} ASCII without a layout provider`, () => {
      expect(draw(chain(dir, 2), false).join('\n')).toMatchSnapshot()
    })
    it(`${dir} SVG`, () => {
      expect(renderMermaidSVG(chain(dir, 2))).toMatchSnapshot()
    })
  }
})

/**
 * #3259: `attachesAt` took a decision's slant only as the box-drawing `╱` and `╲`, so with
 * `useAscii` (`/` and `\`) its slant ports were not spread and the charset drew different
 * strokes. The grid is the same in both charsets, so an ASCII-only drawing must occupy the
 * same cells as the unicode one wherever the glyph widths agree (those samples below). The
 * unicode drawings are the ones compared with mermaid@12.3.0 (`scripts/ascii-topology.ts`).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { allForkFixes } from '../demo/fork-fixes-data.ts'
import { samples } from '../samples/samples-data.ts'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

/** Which cells hold a glyph, whatever the glyph. */
const cells = (text: string): string =>
  text
    .split('\n')
    .map((l) =>
      [...l]
        .map((c) => (c === ' ' ? ' ' : 'x'))
        .join('')
        .trimEnd(),
    )
    .join('\n')

const sample = (title: string): string =>
  samples.find((s) => s.title === title)!.source
const entry = (id: string): string =>
  allForkFixes.find((f) => f.id === id)!.source
const direct = (src: string, dir: string): string =>
  src.replace(/^(\s*(?:graph|flowchart))\s+\w+/m, `$1 ${dir}`)

const same = (src: string): void => {
  const unicode = renderMermaidASCII(src, { colorMode: 'none' })
  const ascii = renderMermaidASCII(src, { colorMode: 'none', useAscii: true })
  expect(cells(ascii)).toBe(cells(unicode))
}

afterEach(() => registerAsciiLayout(undefined))

describe('ASCII-only borders spread a decision’s slant ports like the unicode ones (#3259)', () => {
  it.each([
    'Decision Self-Loop with Duplicate Edges',
    'Direction: Right-Left (RL)',
    'Parallelogram Shapes (LR)',
    'Parallelogram Shapes (RL)',
    'Flowchart: CJK Labels',
  ])('%s', (title) => {
    same(sample(title))
  })

  it.each(['LR', 'RL', 'TD', 'BT'])('decision sample, %s', (dir) => {
    same(direct(sample('Decision Self-Loop with Duplicate Edges'), dir))
  })

  it('three and four edges between two decisions, LR and RL', () => {
    for (const dir of ['LR', 'RL']) {
      same(
        `flowchart ${dir}\n  A{ES09B} -->|8wr| B{0u158Y}\n  A -->|PZ| B\n  B -.->|5dJ| A`,
      )
    }
  })

  it.each(['TD', 'BT'])(
    'a decision’s labelled lanes with a layout provider, %s',
    (dir) => {
      registerAsciiLayout(asciiLayoutProvider)
      same(direct(entry('ascii-parallel-lanes-hint-order'), dir))
    },
  )
})

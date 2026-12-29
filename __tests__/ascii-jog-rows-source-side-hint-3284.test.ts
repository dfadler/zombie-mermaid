/**
 * #3284: the bend hints come from a layout with mermaid's label boxes for every
 * flowchart, and `planJogRows` follows them in two more places.
 *
 * - `ascii-arrowless-cluster-entry` `jobs --> db`: mermaid@12.3.0 bends it at
 *   0.42. The one free column between the two frames is the gap's middle
 *   (0.50), so the gap gets one more column and the bend lies before it.
 * - `ascii-parallel-lanes-hint-order` rendered LR: the two outer strokes of a
 *   decision's parallel pairs bend at 0.44; they were drawn at 0.23.
 *
 * Without a provider there are no hints and nothing changes. (SVG and ASCII
 * snapshots of the lanes are in svg-terminal-jogs-3233; the arrowless entry's
 * are the fork-fixes goldens.)
 */
import { afterEach, describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { allForkFixes } from '../demo/fork-fixes-data.ts'
import { samples } from '../samples/samples-data.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'
import { readGrid } from '../scripts/lib/ascii-topology.ts'

const entry = (id: string): string =>
  allForkFixes.find((f) => f.id === id)!.source

const ARROWLESS = entry('ascii-arrowless-cluster-entry')
const LANES = entry('ascii-parallel-lanes-hint-order').replace(
  'flowchart BT',
  'flowchart LR',
)

const draw = (src: string, hints: boolean): string[] => {
  registerAsciiLayout(hints ? asciiLayoutProvider : undefined)
  return renderMermaidASCII(src, { colorMode: 'none' }).split('\n')
}

afterEach(() => registerAsciiLayout(undefined))

describe('planJogRows follows a bend hint before the gap’s middle (#3284)', () => {
  it('jobs --> db bends before the middle of the gap, on a column of the gutter', () => {
    const edges = readGrid(ARROWLESS).edges
    const jobs = edges.find((e) => e.from === 'jobs')!
    // Real: 0.42. One gutter column drew it at exactly 0.50.
    expect(jobs.bend).toBeGreaterThan(0.38)
    expect(jobs.bend).toBeLessThan(0.48)
    // The gutter between the frames is two columns: the trunk and a clear one.
    const lines = draw(ARROWLESS, true)
    expect(lines.some((l) => l.includes('├─┼┘ └'))).toBe(true)
    expect(lines.some((l) => l.includes('│┌┴┼►│ db │'))).toBe(true)
  })

  it('without a provider the arrowless entry is drawn as before', () => {
    const lines = draw(ARROWLESS, false)
    expect(lines.some((l) => l.includes('┌┴┼►'))).toBe(false)
  })

  it('the outer strokes of a decision’s parallel pairs bend mid-gap, where mermaid bends them', () => {
    const edges = readGrid(LANES).edges
    // Real: 0.44 for the first and the last; they were at 0.23.
    expect(edges[0]!.bend).toBeCloseTo(0.46, 1)
    expect(edges[3]!.bend).toBeCloseTo(0.46, 1)
    expect(Math.abs(edges[0]!.bend! - 0.5)).toBeLessThanOrEqual(0.05)
    expect(Math.abs(edges[3]!.bend! - 0.5)).toBeLessThanOrEqual(0.05)
    // All four labels stay, each on its own stroke.
    const text = draw(LANES, true).join('\n')
    for (const label of ['VW', '38', 'Fp', 'Zq']) expect(text).toContain(label)
  })

  it('a decision’s single stroke from a side vertex keeps its column: only a duplicate follows the hint', () => {
    // `D -->|f| E` leaves by the bottom vertex beside `C -->|e| D`'s return;
    // moved mid-gap its label ran into `e`.
    const text = draw(
      `graph LR
D{d} -->|a| B
B -->|b| D
D -->|c| C
C -->|e| D
D -->|f| E
D -->|g| F
E -->|h| D`,
      true,
    ).join('\n')
    expect(text).not.toMatch(/ef|fe/)
    expect(text).toMatch(/(?<![a-zA-Z])e(?![a-zA-Z])/)
  })
})

describe('two turns drawn on one cell are a straight run (#3284)', () => {
  it('Git Branching, plain ASCII: no mark on the run into the decision', () => {
    registerAsciiLayout(asciiLayoutProvider)
    const text = renderMermaidASCII(
      samples.find((x) => x.title.includes('Git Branching'))!.source,
      { colorMode: 'none', useAscii: true },
    )
    // The forward stroke is one run from the box to the decision's vertex.
    expect(text).toMatch(/\+-+>\//)
    expect(text).not.toMatch(/\+-+\+-+>\//)
  })
})

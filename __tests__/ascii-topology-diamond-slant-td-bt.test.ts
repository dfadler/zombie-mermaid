/**
 * Refs #3161. The topology gate reads a decision's start off the drawn first stroke
 * cell: in a vertical flow a start left of the diamond's middle column is on its
 * lower-left slant (B/L), right of it the lower-right one (B/R), on it the vertex (B).
 * mermaid@12.3.0 and ELK leave a decision on its slants; the grid draws the strokes
 * under the slant glyphs, which is what the gate now measures.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { allForkFixes } from '../demo/fork-fixes-data.ts'
import { samples } from '../samples/samples-data.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'
import { measureSample, readGrid } from '../scripts/lib/ascii-topology.ts'

const lanes = allForkFixes.find(
  (f) => f.id === 'ascii-parallel-lanes-hint-order',
)!.source
const decision = samples.find(
  (s) => s.title === 'Decision Self-Loop with Duplicate Edges',
)!.source

const dirOf = (src: string, dir: string): string =>
  src.replace(/^(\s*(?:graph|flowchart))\s+\w+/m, `$1 ${dir}`)

const starts = (src: string): string[] =>
  readGrid(src).edges.map((e) => e.start.join(''))

describe('a decision’s slant start in TD/BT is measured where it is drawn', () => {
  it.each([
    ['TD', ['BL', 'BL', 'BR', 'BR']],
    ['BT', ['TL', 'TL', 'TR', 'TR']],
  ] as const)(
    'lanes sample %s: left and right slants, the vertex stays the flow face',
    (dir, want) => {
      registerAsciiLayout(asciiLayoutProvider)
      // Edge order: VW, 38 (both on the left slant), Fp, Zq (both on the right slant): four ports, as mermaid@12.3.0.
      // Two edges to one target keep their declaration order across the slants (#3161).
      expect(starts(dirOf(lanes, dir))).toEqual(want)
    },
  )

  it.each(['TD', 'BT'] as const)(
    'lanes sample %s: every start is on the ELK face (VW leaves on the left slant)',
    (dir) => {
      registerAsciiLayout(asciiLayoutProvider)
      const c = measureSample(dirOf(lanes, dir))
      expect(c.faceEnds - c.faceOk).toBe(0)
    },
  )

  it.each(['TD', 'BT'] as const)(
    'decision sample %s: the left and the right lane starts read as slants',
    (dir) => {
      registerAsciiLayout(asciiLayoutProvider)
      const s = starts(dirOf(decision, dir))
      expect([s[1], s[5]]).toEqual(dir === 'TD' ? ['BL', 'BR'] : ['TL', 'TR'])
    },
  )

  // mermaid@12.3.0 leaves a decision's four strokes on four ports and bends each one
  // in the gap below it, not along the decision's own bottom row, with every label on
  // its drop (#3161).
  it.each(['TD', 'BT'] as const)(
    'lanes sample %s: the four strokes bend below the decision and keep their labels',
    (dir) => {
      registerAsciiLayout(asciiLayoutProvider)
      const lines = renderMermaidASCII(dirOf(lanes, dir), {
        colorMode: 'none',
      }).split('\n')
      const vertex = lines.findIndex((l) =>
        l.includes(dir === 'TD' ? '╲─╱' : '╱─╲'),
      )
      const beside = lines[dir === 'TD' ? vertex : vertex]!
      // Strokes at both sides of the vertex, none running along its row.
      expect(beside).toMatch(/│.*│/)
      expect(beside).not.toMatch(/[┌┐└┘━┄]/)
      const bends = lines.filter((l) => /[┌┐└┘]/.test(l) && /[┄━─]{2}/.test(l))
      expect(bends.length).toBeGreaterThanOrEqual(2)
      // The two labels of a pair never touch (CodeRabbit on #3272).
      expect(lines.join('\n')).not.toMatch(/FpZq|ZqFp|VW38|38VW/)
      // mermaid@12.3.0 puts the four labels on one row of their drops, a gap apart.
      const row = lines.filter((l) => l.includes('VW'))
      expect(row).toHaveLength(1)
      expect(row[0]).toMatch(/VW +38 +Fp +Zq/)
      for (const label of ['VW', '38', 'Fp', 'Zq']) {
        expect(lines.filter((l) => l.includes(label))).toHaveLength(1)
      }
    },
  )

  it('keeps LR on the right-leaving reading', () => {
    registerAsciiLayout(asciiLayoutProvider)
    expect(starts(dirOf(decision, 'LR'))[1]).toBe('TR')
  })
})

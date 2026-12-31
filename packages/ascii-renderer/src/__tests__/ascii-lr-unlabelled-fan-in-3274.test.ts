/**
 * #3274: unlabelled edges from different sources that all bend into one side
 * face (LR/RL) used to share one trunk and one arrowhead. Mermaid@12.3.0 ends
 * each on a cell of its own of the face (`A & B --> C`: A at y 75, B at y 85,
 * RL the same on the right face), so each takes its own stroke, the one from the
 * higher source on the higher cell.
 *
 * The bare package registers no layout provider, which is where the trunk was
 * drawn (the `zombie-mermaid` entry point lays the same graphs out with ELK's
 * ports): these tests use the bare package, and the provider path is covered
 * by `ascii-lr-fan-in-lanes-1467.test.ts` and the gates in
 * `scripts/ascii-topology.ts`.
 */
import { describe, it, expect } from 'vitest'
import { renderMermaidASCII } from '@zombie-mermaid/ascii-renderer'

const render = (src: string, o: object = {}): string[] =>
  renderMermaidASCII(src, { colorMode: 'none', ...o })
    .split('\n')
    .map((l) => l.trimEnd())

/** Rows of every arrowhead glyph in `rows`. */
const headRows = (rows: string[], head: string): number[] =>
  rows.flatMap((r, i) => (r.includes(head) ? [i] : []))

describe('unlabelled fan-in into a side face takes a cell per edge (#3274)', () => {
  it('LR: A & B --> C ends two strokes on C, A_s above B_s', () => {
    const rows = render('graph LR\nA & B --> C')
    const heads = headRows(rows, '►')
    expect(heads).toHaveLength(2)
    expect(new Set(heads).size).toBe(2)
    const a = rows.findIndex((r) => r.includes('│ A ├'))
    const b = rows.findIndex((r) => r.includes('│ B ├'))
    // A starts above B and its stroke ends above B's.
    expect(a).toBeLessThan(b)
    expect(heads[0]!).toBeLessThan(a + 4)
    expect(heads[1]!).toBeGreaterThan(heads[0]!)
  })

  it('RL: the same on the right face of C', () => {
    const rows = render('graph RL\nA & B --> C')
    const heads = headRows(rows, '◄')
    expect(heads).toHaveLength(2)
    expect(new Set(heads).size).toBe(2)
  })

  it('draws the ASCII charset the same way', () => {
    const out = render('graph LR\nA & B --> C', { useAscii: true }).join('\n')
    expect(out.match(/>/g)).toHaveLength(2)
  })

  it('two siblings joining one node end on two cells, D above E', () => {
    // As mermaid@12.3.0 ends them (D at y 131, E at y 141).
    const rows = render('graph LR\nB --> D\nB --> E\nD --> End\nE --> End')
    // Two arrowheads on End's left border, on two rows.
    const into = rows.flatMap((r, i) => (r.includes('►│     │') ? [i] : []))
    expect(into).toHaveLength(2)
    expect(into[1]! - into[0]!).toBeGreaterThanOrEqual(2)
    // D's stroke ends on the upper one: it comes down from the row above B's.
    const d = rows.findIndex((r) => r.includes('│ D ├'))
    const e = rows.findIndex((r) => r.includes('│ E ├'))
    expect(d).toBeLessThan(into[0]!)
    expect(e).toBeGreaterThan(into[1]!)
  })
})

describe('groups the spread leaves alone (#3274)', () => {
  // #3291: a straight edge among bent ones is spread with them, as
  // mermaid@12.3.0 ends them (y 117, 124, 131 on C's left face).
  it('a straight edge among them takes the middle cell, a cell each', () => {
    const out = render('graph LR\nA & B & D --> C').join('\n')
    expect(out.match(/►/g)).toHaveLength(3)
  })

  it('a bypass joined by a straight edge keeps one trunk (B over C is not derived)', () => {
    // mermaid@12.3.0 ends B above C here; the grid routes B under, so a
    // spread would put it below C. Both strokes stay on A's one trunk.
    const out = render(
      'graph LR\nA\nB\nB --> A\nA --> A\nB --> C\nC --> A',
    ).join('\n')
    expect(out).toContain('┬─►│ A')
  })

  it('a bypass that holds its own ports keeps them', () => {
    const out = render('flowchart LR\n  A --> B\n  A --> C\n  B --> C').join(
      '\n',
    )
    expect(out.match(/►/g)).toHaveLength(3)
    expect(out).not.toMatch(/▲/)
  })
})

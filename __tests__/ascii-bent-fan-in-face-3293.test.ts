/**
 * #3293: three or more unlabelled edges that all bend into one node's side
 * face (LR/RL) shared one trunk and one arrowhead in the bare package: the
 * face has three interior rows, `landFanIn` (port-offsets.ts) places ends a
 * stroke spacing apart, and the outer cells fell on the corners, so it placed
 * none. mermaid@12.3.0 ends each edge on its own point of the face (`A`, `B`,
 * `D`, `E` into `C`: y 160, 165, 171, 176, in source order top to bottom).
 *
 * The face now grows to hold a cell per edge, and the gap before the node a
 * leg column per edge of the fuller side. Both with and without a layout
 * provider (the provider sizes the face from ELK's ends and already drew one
 * arrowhead per edge). SVG has no analogue: its ports are not cells.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints = false, o: object = {}): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none', ...o })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const four = (dir: string): string =>
  `graph ${dir}\n  A --> C\n  B --> C\n  D --> C\n  E --> C\n  C --> F`

/** Rows holding an arrowhead `head` that touches a box border on its `side`. */
const landings = (rows: string[], head: string, side: 'before' | 'after') =>
  rows.flatMap((r, i) =>
    (side === 'after' ? r.includes(`${head}│`) : r.includes(`│${head}`))
      ? [i]
      : [],
  )

describe('bent fan-ins into one side face end on a cell each (#3293)', () => {
  for (const hints of [false, true]) {
    const mode = hints ? 'with' : 'without'
    it(`LR ${mode} a layout provider: four sources, four arrowheads on C's left face`, () => {
      const rows = draw(four('LR'), hints)
      const text = rows.join('\n')
      // Four into C plus `C --> F`.
      expect(text.match(/►/g)).toHaveLength(5)
      const into = landings(rows, '►', 'after')
      expect(new Set(into).size).toBe(into.length)
      // No two strokes merge: the old trunk met C through a tee.
      expect(text).not.toMatch(/[├┤]─►/)
    })

    it(`RL ${mode} a layout provider: the mirror image`, () => {
      const rows = draw(four('RL'), hints)
      expect(rows.join('\n').match(/◄/g)).toHaveLength(5)
      const into = landings(rows, '◄', 'before')
      expect(new Set(into).size).toBe(into.length)
    })
  }

  it('the ends keep the sources order, top to bottom, two cells apart', () => {
    const rows = draw(four('LR'))
    const c = rows.findIndex((r) => r.includes('│ C ├'))
    const into = landings(rows, '►', 'after').filter(
      (i) => !rows[i]!.includes('│ C ├'),
    )
    expect(into.map((i) => i - c)).toEqual([-3, -1, 1, 3])
    // A is the top source and takes the top cell: its drop is the column
    // nearest C, as mermaid@12.3.0 routes it (A and E bend at x 204, B and D at 184).
    const top = rows[into[0]!]!
    const a = rows.findIndex((r) => r.includes('│ A ├'))
    expect(rows[a]!.indexOf('┐')).toBe(top.indexOf('└'))
  })

  it('six sources: the gap holds three leg columns a side', () => {
    const rows = draw(
      'graph LR\n  A --> C\n  B --> C\n  D --> C\n  E --> C\n  G --> C\n  H --> C',
    )
    const into = landings(rows, '►', 'after')
    expect(into).toHaveLength(6)
    expect(new Set(into).size).toBe(6)
  })

  it('draws the ASCII charset the same way', () => {
    const text = draw(four('LR'), false, { useAscii: true }).join('\n')
    expect(text.match(/>/g)).toHaveLength(5)
  })
})

describe('faces the growth leaves alone (#3293)', () => {
  it('two bent edges fit the three rows a face already has', () => {
    const rows = draw('graph LR\nA & B --> C')
    const c = rows.findIndex((r) => r.includes('│ C │'))
    // C keeps its 5-row box.
    expect(rows[c - 2]).toMatch(/┌───┐$/)
    expect(rows[c + 2]).toMatch(/└───┘$/)
  })

  it('a straight edge among them keeps the shared trunk and the 3-row face', () => {
    const rows = draw('graph LR\nA & B & D --> C')
    expect(rows.join('\n').match(/►/g)).toHaveLength(1)
    const c = rows.findIndex((r) => r.includes('─►│ C │'))
    expect(rows[c - 2]).toMatch(/┌───┐$/)
  })

  it('a labelled edge among them keeps the placing it has', () => {
    const rows = draw(
      'graph LR\n  A --> C\n  B -->|x| C\n  D --> C\n  E --> C\n  C --> F',
    )
    const c = rows.findIndex((r) => r.includes('│ C ├'))
    expect(rows[c - 2]).toMatch(/┌───┐ +┌───┐$/)
  })

  it('a TD fan-in is not a side face', () => {
    const rows = draw('graph TD\n  A --> C\n  B --> C\n  D --> C\n  E --> C')
    const c = rows.findIndex((r) => r.includes(' C '))
    expect(rows[c - 2]).toMatch(/┌─+┐/)
    expect(rows[c + 2]).toMatch(/└─+┘/)
  })
})

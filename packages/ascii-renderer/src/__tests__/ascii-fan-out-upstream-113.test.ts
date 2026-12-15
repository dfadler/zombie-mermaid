/**
 * Regression tests for upstream lukilabs/beautiful-mermaid#113 (fixing
 * upstream issues #111 and #112): ASCII fan-out routing.
 *
 * - #111: sibling edges from one source (TB, labelled) must leave the source
 *   on a single row, each label sitting on its own vertical branch (since #1408 option C, drawn on the stroke), instead
 *   of later edges detouring to a lower row. The source is centred over its
 *   targets, so the outer edges leave its sides and the middle one its
 *   bottom border.
 * - #112: in an LR fan-out, a sibling edge's label widens the source's border
 *   column; the first edge's box-start connector must stay flush on the
 *   source box's real border rather than drifting right with the grid cell.
 *
 * This fork solves these through edge-bundling / draw-bundles / draw-arrows
 * rather than porting upstream's pathfinder changes; these tests pin the
 * rendered outcome, not the mechanism.
 */
import { describe, it, expect } from 'vitest'
import { renderMermaidASCII } from '@zombie-mermaid/ascii-renderer'

const lines = (s: string): string[] => s.split('\n').map((l) => l.trimEnd())

const TD_FANOUT = `flowchart TB
    Src["Source"]
    Left["Left Target"]
    Center["Center Target"]
    Right["Right Target"]
    Src -->|left*| Left
    Src -->|center*| Center
    Src -->|right*| Right`

describe('upstream #111: TB fan-out siblings leave the source on one row', () => {
  it('renders the source centred with labels on their own vertical branches (unicode)', () => {
    const out = renderMermaidASCII(TD_FANOUT, { colorMode: 'none' })
    expect(lines(out)).toEqual([
      '                    ┌───────────────┐',
      '                    │               │',
      '                    │     Source    │',
      '                    │               │',
      '                    └─────┬─┬─┬─────┘',
      '                          │ │ │',
      '       ┌──────────────────┘ │ └───────────────────┐',
      '       │                    │                     │',
      '     left*               center*               right*',
      '       │                    │                     │',
      '       ▼                    ▼                     ▼',
      '┌─────────────┐     ┌───────────────┐     ┌──────────────┐',
      '│             │     │               │     │              │',
      '│ Left Target │     │ Center Target │     │ Right Target │',
      '│             │     │               │     │              │',
      '└─────────────┘     └───────────────┘     └──────────────┘',
    ])
  })

  it('has exactly one horizontal run row, on the source row (ASCII)', () => {
    const out = lines(
      renderMermaidASCII(TD_FANOUT, { colorMode: 'none', useAscii: true }),
    )
    // All three edges leave the source's bottom face, as Mermaid draws them,
    // and bend on one shared row just below it. The buggy upstream output put
    // a second run (the "right*" detour) on a lower row: below that bar row
    // nothing but the targets' borders may carry a run.
    const sourceIdx = out.findIndex((l) => l.includes('Source'))
    expect(out[sourceIdx]!.trim()).toMatch(/^\|\s+Source\s+\|$/)
    const below = out.slice(sourceIdx + 4)
    expect(
      below.filter((l) => !l.startsWith('+') && /-{3,}/.test(l)),
    ).toHaveLength(1)
    // No label is stranded on a horizontal segment.
    expect(out.join('\n')).not.toMatch(/[-─]\/?(center|right)\*[-─]/)
  })
})

// Wrapped in a subgraph: an unwrapped LR fan-out is centred over its children
// since #2163, so its edges leave the top and bottom borders and nothing sits
// on the right border. The frame keeps the original one-sided layout.
const LR_FANOUT_FRAMED = `flowchart LR
  subgraph s
  Src["Source"]
  Top["Top Target"]
  Mid["Middle Target"]
  Bot["Bottom Target"]
  Src -->|top*| Top
  Src -->|mid*| Mid
  Src -->|bot*| Bot
  end`

describe('upstream #112: LR fan-out box-start connector stays on the border', () => {
  it('places ├ directly under the source box right border column (unicode)', () => {
    const out = lines(
      renderMermaidASCII(LR_FANOUT_FRAMED, { colorMode: 'none' }),
    )
    const top = out.findIndex((l) => l.includes('┌────────┐'))
    const sourceRow = out.find((l) => l.includes('Source'))!
    const borderCol = sourceRow.indexOf('├')
    expect(borderCol).toBe(out[top]!.indexOf('┐'))
    // Every row of the source box (top border down to bottom border) agrees
    // on the border column.
    expect(out[top]![borderCol]).toBe('┐')
    expect(out[top + 4]![borderCol]).toBe('┘')
    // The connector is the border glyph itself, not preceded by a gap.
    expect(sourceRow[borderCol - 1]).toBe(' ')
    expect(sourceRow.slice(sourceRow.indexOf('│ Source'), borderCol)).toBe(
      '│ Source ',
    )
  })

  it('renders the full fan-out with ├ flush on the border and a stroke cell before the label (unicode)', () => {
    const out = renderMermaidASCII(LR_FANOUT_FRAMED, { colorMode: 'none' })
    const rows = lines(out)
    const top = rows.findIndex((l) => l.includes('┌────────┐'))
    expect(
      rows.slice(top, top + 6).map((l) => l.replace(/^│ | │$/g, '').trimEnd()),
    ).toEqual([
      '┌────────┐       ┌───────────────┐',
      '│        │       │               │',
      '│ Source ├─top*─►│   Top Target  │',
      '│        │       │               │',
      // The Mid and Bot edges bend the same way at different depths, so each
      // has its own stem out of the bottom border (#1308).
      '└────┬─┬─┘       └───────────────┘',
      '     │ │',
    ])
  })
})

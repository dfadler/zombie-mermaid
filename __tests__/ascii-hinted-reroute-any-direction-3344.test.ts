/**
 * #3344, #3345: #3340 kept a hinted edge's first route when its port cell was
 * taken, instead of an L along its end node's own border, but only in a
 * horizontal flow between plain nodes. The same fallback was still drawn
 *
 * - in vertical flows (`State: Notes`: the note's connector along the note's
 *   bottom border; `State: Connection Lifecycle`: `done ├───────╰`), and
 * - for a decision's edge (`ascii-parallel-lanes-hint-order` rendered LR: the
 *   `Fp` arrowhead inside `F1`).
 *
 * Two causes in port-offsets.ts kept the rule narrow: `landFanIn` moved a
 * fan-in sibling's bend row past a node in a vertical flow (provider TD/BT
 * seed 50 drew `n3 --- n4` through `n9Oy`), and `planJogRows` gave the inner
 * lane of a decision's parallel pair no bend from the hint. Both are fixed
 * and the rule holds for every hinted route. Without a provider nothing
 * changes. SVG has no analogue: its routes are ELK's own.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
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

const seed50 = (dir: string): string => `flowchart ${dir}
  n0("dekcfy")
  n1["8CN0J"]
  n2["n9Oy"]
  n3["w4"]
  n4(["aP6575v"])
  n3 ---|d| n4
  n3 -.->|9| n1
  n1 -->|valueOf| n2
  n0 -->|bvO| n3
  n3 -->|B6| n2
  n2 ==>|K| n4
`
const lanes = (dir: string): string => `flowchart ${dir}
  n1["F1"]
  n2["l2"]
  n3{"3D"}
  n3 -.->|VW| n2
  n3 ---|38| n2
  n3 -->|Fp| n1
  n3 ==>|Zq| n1
`
const notes = `stateDiagram-v2
  [*] --> Active
  note right of Active : this is a note
  Active --> Idle
  note left of Idle
    a note
    over two lines
  end note
  Idle --> [*]
`
const lifecycle = `stateDiagram-v2
  [*] --> Closed
  Closed --> Connecting : connect
  Connecting --> Connected : success
  Connecting --> Closed : timeout
  Connected --> Disconnecting : close
  Connected --> Reconnecting : error
  Reconnecting --> Connected : success
  Reconnecting --> Closed : max_retries
  Disconnecting --> Closed : done
  Closed --> [*]
`

/** Rows of the box that holds `text`, top border to bottom border. */
const boxRows = (rows: string[], text: string): string[] => {
  const mid = rows.findIndex((r) => r.includes(text))
  const top = rows.findLastIndex((r, i) => i < mid && /[╭┌]─+[╮┐]/.test(r))
  const bottom = rows.findIndex((r, i) => i > mid && /[╰└]/.test(r))
  return rows.slice(top, bottom + 1)
}

describe('a hinted route keeps its first route in a vertical flow (#3344)', () => {
  it('TD seed 50: `K` leaves the bottom face of `n9Oy` as a Z, and no stroke crosses the box', () => {
    const rows = draw(seed50('TD'), true)
    const box = boxRows(rows, 'n9Oy')
    // mermaid@12.3.0: `[176,522] [176,606] [142,606] [142,626]`, out of the
    // middle of the bottom face, across, into `aP6575v`.
    expect(box.at(-1)).toMatch(/└─{3}┬─{3}┘/)
    expect(box[0]).toMatch(/┌─{7}┐/)
    for (const r of box.slice(1, -1)) expect(r).toMatch(/│ {2}(?:n9Oy| {4}) │/)
    expect(rows.join('\n')).toMatch(/┌━+K━+┘/)
  })

  it('BT seed 50: the same, upside down', () => {
    const rows = draw(seed50('BT'), true)
    const top = rows.findIndex((r) => /┌─{3}┴─{3}┐$/.test(r))
    expect(top).toBeGreaterThan(0)
    for (const r of rows.slice(top + 1, top + 4))
      expect(r).toMatch(/│ {2}(?:n9Oy| {4}) │$/)
    expect(rows[top + 4]).toMatch(/└─{7}┘$/)
    expect(rows.join('\n')).toMatch(/└━+K━+┐/)
  })

  it('State: Notes: the connector leaves the note’s bottom face, its border whole', () => {
    const rows = draw(notes, true)
    // mermaid@12.3.0: `[337,219] [337,253] [337,329]`, straight down out of
    // the note's bottom face.
    expect(rows.find((r) => r.includes('└') && r.includes('┬'))).toMatch(
      /└─{8}┬─{7}┘$/,
    )
    expect(rows.join('\n')).not.toMatch(/┄─/)
  })

  it('State: Connection Lifecycle: `Closed --> [*]` leaves a bottom port, not the corner', () => {
    const rows = draw(lifecycle, true)
    // mermaid@12.3.0: `[151,106] [151,146] [87,146] [87,186]`.
    expect(boxRows(rows, 'Closed').at(-1)).toMatch(/ ╰─{4}┬─{3}┬─{3}╯/)
    expect(rows.join('\n')).not.toMatch(/├─+╰/)
  })
})

describe('a decision’s hinted edge keeps its first route (#3345)', () => {
  it('LR: `Fp` ends on the face of `F1`, bent beside it as the inner lane of its pair', () => {
    const rows = draw(lanes('LR'), true)
    const box = boxRows(rows, 'F1')
    expect(box[0]).toMatch(/┌─{4}┐$/)
    // mermaid@12.3.0: `Fp` turns at x 269 of 171 to 289, beside `F1`; `38`
    // the same beside `l2`.
    expect(box[1]).toMatch(/ {3}└►│ {4}│$/)
    // #3345: its label is on the run out of the decision, not beside the turn.
    expect(rows.find((r) => r.includes('Fp'))).toMatch(/╱─+Fp─+┐$/)
    expect(rows.find((r) => r.includes('l2'))).toMatch(/┆ {5}│ l2 │$/)
    expect(boxRows(rows, 'l2').at(-2)).toMatch(/┆ {3}┌─┤ {4}│$/)
    expect(rows.join('\n')).not.toMatch(/[▲▼]/)
  })

  it('RL: the same, mirrored', () => {
    const rows = draw(lanes('RL'), true)
    const box = boxRows(rows, 'F1')
    expect(box[0]).toMatch(/^┌─{4}┐/)
    expect(box[1]).toMatch(/^│ {4}│◄┘/)
    expect(rows.join('\n')).not.toMatch(/[▲▼]/)
  })

  it('TD: the four strokes still drop on four ports, each label on its drop', () => {
    const rows = draw(lanes('TD'), true)
    expect(rows.find((r) => r.includes('VW'))).toMatch(/^VW 38 {7}Fp Zq$/)
  })
})

describe('without a provider the routes are the grid’s own (#3344, #3345)', () => {
  it('TD seed 50: `K` drops straight out of `n9Oy`', () => {
    const rows = draw(seed50('TD'), false)
    expect(boxRows(rows, 'n9Oy').at(-1)).toMatch(/└─{3}┬─{6}┘/)
    expect(rows.find((r) => /^ +K/.test(r))).toMatch(/^ {5}K {9}│$/)
  })

  it('LR lanes: `Fp` and `Zq` reach `F1` by its side and bottom faces', () => {
    const rows = draw(lanes('LR'), false)
    expect(rows.find((r) => r.includes('F1'))).toMatch(/┃ {5}└─►│ F1 │$/)
    expect(rows.at(-1)).toMatch(/└━+Zq━+┘$/)
  })
})

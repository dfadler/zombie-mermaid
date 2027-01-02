/**
 * Duplicate edges of a diagonal pair, drawn by the bare package (no layout
 * provider): no lane offset is clear, so both take one Z route. Each needs a
 * stroke of its own, as mermaid@12.3.0 draws them side by side.
 */
import { describe, it, expect } from 'vitest'
import { hiddenEdges, readGrid } from '../scripts/lib/ascii-topology.ts'

describe('bare duplicate edges on one Z route', () => {
  it('draws the two side by side, hiding neither', () => {
    const { edges } = readGrid(
      `flowchart TD
  n0("ESx41")
  n1(["cM5h"])
  n2("x7aN")
  n3("Go")
  n0 -->|5XrJAVb| n0
  n0 -->|dJ5Het| n2
  n1 -->|0| n2
  n0 -->|7tXpUQ85| n2`,
      true,
    )
    const [a, b] = edges.filter((e) => e.from === 'n0' && e.to === 'n2')
    expect(a!.pts![0]!.x).not.toBe(b!.pts![0]!.x)
    expect(a!.endCell).not.toBe(b!.endCell)
    expect(hiddenEdges(edges)).toBe(0)
  })

  it('leaves them on one route where the source leg has no room', () => {
    const { edges } = readGrid(
      `flowchart LR
  n0(["9jvB6"])
  n1("i33j5c")
  n2["1T74lC"]
  n3["A4X"]
  n4("JgC0w8")
  n2 -->|gC6y2Ui6| n4
  n1 -.-> n3
  n1 -->|hs| n4
  n4 ---|LdNMs| n3
  n1 -.->|kW2nn| n3`,
      true,
    )
    const [a, b] = edges.filter((e) => e.from === 'n1' && e.to === 'n3')
    expect(a!.pts).toEqual(b!.pts)
  })
})

describe('bare LR duplicate edges on one Z route', () => {
  it('grows the side faces so that both strokes fit', () => {
    const { edges } = readGrid(
      `flowchart LR
  n0("32x4vML")
  n1(["dL0vJo2"])
  n2("x6q")
  n2 --> n1
  n0 -.->|ae| n1
  n0 --- n1`,
      true,
    )
    expect(hiddenEdges(edges)).toBe(0)
  })
})

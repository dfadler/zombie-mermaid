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
})

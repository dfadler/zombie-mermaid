import { describe, it, expect, vi } from 'vitest'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import {
  describeSample,
  addCounts,
  compareFaces,
  compareEnds,
  compareLoops,
  compareSpots,
  emptyCounts,
  inScope,
  isExact,
  scoreSubgraphLoops,
  subgraphLoopCases,
  isGraph,
  measureEr,
  measureSample,
  missLines,
  readErText,
  readGrid,
  realBendLine,
  measureRealBends,
  compareRealBends,
  routesByHint,
  realEnds,
  runsOf,
  sameRun,
  MIN_REAL_RUN,
  compareReal,
  drawnGeometry,
  labelProblems,
  fromWall,
  hiddenEdges,
  hookSides,
  leaveFrame,
  lostText,
  realLines,
  routeCrossings,
  startAt,
} from '../scripts/lib/ascii-topology.ts'
import type { AsciiLayoutHints } from '@zombie-mermaid/ascii-renderer'
import type { Spot } from '../scripts/lib/ascii-topology.ts'

const spot = (main: number, cross: number, size = 10): Spot => ({
  main,
  cross,
  size,
})

describe('compareSpots', () => {
  it('counts layer relation, in-layer order and alignment per pair', () => {
    // ELK px: A and B share a layer (within 20 px), C is below.
    const elk = {
      A: spot(0, 0, 100),
      B: spot(10, 200, 100),
      C: spot(300, 100, 100),
    }
    // Grid cells: same shape.
    const same = { A: spot(0, 0, 10), B: spot(1, 20, 10), C: spot(30, 10, 10) }
    const c = compareSpots(elk, same)
    expect(c).toMatchObject({
      layerPairs: 3,
      layerOk: 3,
      orderPairs: 1,
      orderOk: 1,
      alignOk: 3,
    })
    expect(c.alignDev).toBeCloseTo(0)
  })

  it('flags a swapped order, a collapsed layer and a drifted alignment', () => {
    const elk = {
      A: spot(0, 0, 100),
      B: spot(0, 200, 100),
      C: spot(300, 0, 100),
    }
    const grid = { A: spot(0, 20, 10), B: spot(0, 0, 10), C: spot(0, 0, 10) }
    const c = compareSpots(elk, grid)
    expect(c.orderOk).toBe(0) // B is right of A in ELK, left on the grid
    expect(c.layerOk).toBe(1) // A/B agree; C is a layer later in ELK only
    expect(c.alignOk).toBeLessThan(c.layerPairs)
    expect(isExact(c)).toBe(false)
  })

  it('ignores nodes the grid does not have', () => {
    expect(
      compareSpots({ A: spot(0, 0), Z: spot(9, 9) }, { A: spot(0, 0) })
        .layerPairs,
    ).toBe(0)
  })
})

describe('compareFaces', () => {
  it('matches edges by endpoints, treats a slant as either neighbour, skips unknown edges', () => {
    const grid = [
      { from: 'A', to: 'B', start: ['B' as const], end: ['T' as const] },
      {
        from: 'A',
        to: 'B',
        start: ['R' as const, 'B' as const],
        end: ['L' as const],
      },
    ]
    const end = (face: 'T' | 'B' | 'L' | 'R') => ({ face, order: 0 })
    const hints = {
      nodes: new Map(),
      edges: [
        { index: 0, from: 'A', to: 'B', start: end('B'), end: end('T') },
        { index: 1, from: 'A', to: 'B', start: end('B'), end: end('T') },
        { index: 2, from: 'X', to: 'Y', start: end('B'), end: end('T') },
      ],
    }
    const misses: string[] = []
    expect(compareFaces(grid, hints, misses)).toMatchObject({
      faceEnds: 4,
      faceOk: 3,
    })
    // The end that differs is named, with the edge's position in the grid's order.
    expect(misses).toEqual(['A->B #1 end: ELK T, grid L'])
  })
})

describe('missLines', () => {
  it('names the sample, then each miss, and only when --misses is on', () => {
    const misses = ['A->B #1 end: ELK T, grid L']
    expect(missLines('ENTRY x', misses, true)).toEqual([
      '  ENTRY x',
      '    A->B #1 end: ELK T, grid L',
    ])
    expect(missLines('ENTRY x', misses, false)).toEqual([])
    expect(missLines('ENTRY x', [], true)).toEqual([])
  })
})

describe('self-loop hooks (#2913)', () => {
  it('counts distinct drawn paths per node against the loop edges', () => {
    const e = (from: string, to: string, path?: string) => ({
      from,
      to,
      start: [],
      end: [],
      path,
    })
    expect(
      compareLoops([
        e('A', 'A', '0,0'),
        e('A', 'A', '0,0'),
        e('A', 'B', '1,1'),
      ]),
    ).toMatchObject({ loops: 2, loopHooks: 1 })
    expect(
      compareLoops([e('A', 'A', '0,0'), e('A', 'A', '1,1'), e('B', 'B')]),
    ).toMatchObject({ loops: 3, loopHooks: 3 })
  })

  it('measures one hook per loop, for one loop and for duplicates, in every direction', () => {
    for (const dir of ['TD', 'LR', 'RL', 'BT']) {
      const one = measureSample(`flowchart ${dir}\n  A --> A`)
      expect(one).toMatchObject({ loops: 1, loopHooks: 1 })
      const two = measureSample(`flowchart ${dir}\n  A --> A\n  A --> A`)
      expect(two.loops, dir).toBe(2)
      // mermaid@12.3.0 nests two hooks; the grid draws two.
      expect(two.loopHooks, dir).toBe(2)
      expect(isExact(two), dir).toBe(true)
    }
  })

  it('fails the sample and names the miss when hooks fall short', () => {
    const c = { ...emptyCounts(), loops: 2, loopHooks: 1 }
    expect(isExact(c)).toBe(false)
    expect(describeSample('T', c, false)).toBe(
      'layer 0/0 order 0/0 self-loop hooks 1/2  T',
    )
  })
})

describe('subgraph self-loop cases (#2913)', () => {
  it('gives six shapes per direction, and one direction when asked', () => {
    expect(subgraphLoopCases()).toHaveLength(24)
    const td = subgraphLoopCases(['TD'])
    expect(td).toHaveLength(6)
    expect(td.every((c) => c.source.startsWith('flowchart TD\n'))).toBe(true)
  })

  it('scores a duplicate loop in a frame exact in every direction', () => {
    for (const c of subgraphLoopCases()) {
      const m = measureSample(c.source)
      expect(m.loopHooks, c.title).toBe(m.loops)
      expect(m.faceOk, c.title).toBe(m.faceEnds)
    }
  })
})

describe('scoreSubgraphLoops (#2913)', () => {
  it('scores every case exact and lists only misses, or every case when asked', () => {
    const quiet = scoreSubgraphLoops()
    expect(quiet).toMatchObject({ cases: 24, exact: 24, lines: [] })
    expect(quiet.counts.loopHooks).toBe(quiet.counts.loops)
    const all = scoreSubgraphLoops(true)
    expect(all.lines).toHaveLength(24)
    expect(all.lines[0]).toMatch(/^subgraph loops: layer .* TD 2 loops/)
  })

  it('narrows to the direction after --dir', () => {
    const argv = process.argv
    process.argv = [...argv, '--dir', 'LR']
    try {
      expect(scoreSubgraphLoops()).toMatchObject({ cases: 6, exact: 6 })
    } finally {
      process.argv = argv
    }
  })
})

describe('compareEnds', () => {
  const hint = (from: string, to: string, order: number) => ({
    index: 0,
    from,
    to,
    start: { face: 'B' as const, order: 0 },
    end: { face: 'T' as const, order },
  })
  const hints = (...e: ReturnType<typeof hint>[]): AsciiLayoutHints => ({
    nodes: new Map(),
    edges: e,
  })
  const g = (from: string, to: string, endCell?: string, arrows = 1) => ({
    from,
    to,
    start: [],
    end: [],
    endCell,
    arrows,
  })

  it('counts a shared end cell once where the hints give two positions', () => {
    const h = hints(hint('A', 'C', 0), hint('B', 'C', 1))
    expect(
      compareEnds([g('A', 'C', '1,1'), g('B', 'C', '1,1')], h, 1),
    ).toMatchObject({ endCellsWant: 2, endCells: 1, arrowsWant: 2, arrows: 1 })
    expect(
      compareEnds([g('A', 'C', '1,1'), g('B', 'C', '5,1')], h, 2),
    ).toMatchObject({ endCellsWant: 2, endCells: 2, arrowsWant: 2, arrows: 2 })
  })

  it('wants one cell for ends the hints put at one position, and skips loops and unread ends', () => {
    const h = hints(hint('A', 'C', 0), hint('B', 'C', 0), hint('C', 'C', 1))
    expect(
      compareEnds(
        [g('A', 'C', '1,1'), g('B', 'C', '1,1'), g('C', 'C', '2,2')],
        h,
        3,
      ),
    ).toMatchObject({ endCellsWant: 1, endCells: 1 })
    expect(compareEnds([g('A', 'C'), g('B', 'C')], h, 0)).toMatchObject({
      endCellsWant: 0,
      endCells: 0,
    })
  })

  it('skips a hint with no drawn edge', () => {
    expect(
      compareEnds([g('A', 'C', '1,1')], hints(hint('X', 'Y', 0)), 0),
    ).toMatchObject({ endCellsWant: 0, endCells: 0 })
  })

  it('reads a fan-in bundle as one cell and one arrowhead', () => {
    // Three strokes into a 3-cell-wide target cannot land one by one (#2678).
    const c = measureSample('flowchart TD\n  A & B & C --> D')
    expect(c).toMatchObject({
      endCellsWant: 3,
      endCells: 1,
      arrowsWant: 3,
      arrows: 1,
    })
    expect(describeSample('T', c, false)).toContain(
      'end cells 1/3 arrowheads 1/3',
    )
  })

  it('is exact for separate landings', () => {
    const c = measureSample('flowchart TD\n  A --> B')
    expect(c).toMatchObject({
      endCellsWant: 1,
      endCells: 1,
      arrowsWant: 1,
      arrows: 1,
    })
    expect(describeSample('T', c, false)).not.toContain('end cells')
  })
})

describe('cluster-edge ends (#2913)', () => {
  const SRC =
    'flowchart TD\n  subgraph S\n    a --> b\n  end\n  S --> x\n  b --> y'

  it('reads an edge addressed from a subgraph id under the id, as the hints carry it', () => {
    const { edges } = readGrid(SRC)
    expect(edges.map((e) => `${e.from}>${e.to}`)).toContain('S>x')
  })

  it('scores the cluster edge’s ends: 2 more ends than the member edges alone', () => {
    // Three edges (a>b, S>x, b>y), six ends
    expect(measureSample(SRC).faceEnds).toBe(6)
  })
})

describe('readGrid and measureSample', () => {
  it('reads spots and un-mirrored faces for every direction', () => {
    for (const dir of ['TD', 'BT', 'LR', 'RL']) {
      const g = readGrid(`graph ${dir}\n  A --> B\n  A --> C`)
      expect(Object.keys(g.spots).sort()).toEqual(['A', 'B', 'C'])
      expect(g.edges).toHaveLength(2)
      expect(g.direction).toBe(dir)
      // The first edge leaves A on the flow-forward face.
      const forward = { TD: 'B', BT: 'T', LR: 'R', RL: 'L' }[dir]
      expect(g.edges[0]!.start).toContain(forward)
    }
  })

  it('scores a plain chain as exact in all four directions', () => {
    for (const dir of ['TD', 'BT', 'LR', 'RL']) {
      const c = measureSample(`graph ${dir}\n  A --> B --> C`)
      expect(isExact(c)).toBe(true)
      expect(c.layerPairs).toBe(3)
      expect(c.faceEnds).toBe(4)
      expect(c.faceOk).toBe(4)
    }
  })

  it('aligns layers on the flow-leading edge, so unequal widths stay one layer', () => {
    // ELK centres of User Service and Cache differ by >20 px; their leading edges match.
    for (const dir of ['LR', 'RL', 'TD', 'BT']) {
      const c = measureSample(
        `graph ${dir}\n  C(Mobile App) --> B(API Gateway)\n  B --> E(User Service)\n  B -.-> F(Cache)\n  B ==> G(Queue)`,
      )
      expect(c.layerOk).toBe(c.layerPairs)
    }
  })

  it('keeps a diamond and shorter boxes in one layer in every direction', () => {
    for (const dir of ['LR', 'RL', 'TD', 'BT']) {
      const c = measureSample(
        // #2780: isolated nodes sit beside a taller decision.
        `flowchart ${dir}\n  n0(["n54J9wn"])\n  n1(["m"])\n  n2{"1z"}\n  n3(["5Ux716"])\n  n4("E8Hl7O")\n  n2 --> n0\n  n2 --> n0\n  n2 --> n3\n`,
      )
      expect(c.layerOk, dir).toBe(c.layerPairs)
    }
  })

  it('reads a vertical reciprocal pair where its strokes are drawn', () => {
    const { edges } = readGrid('graph TD\n  A --> B\n  B --> A', true)
    expect(edges[0]!.pts![0]!.x).not.toBe(edges[1]!.pts![0]!.x)
    expect(hiddenEdges(edges)).toBe(0)
  })

  it('sums counts', () => {
    const a = measureSample('graph TD\n  A --> B')
    expect(addCounts(a, emptyCounts())).toEqual(a)
    expect(parseMermaid('graph TD\n  A --> B').nodes.size).toBe(2)
  })
})

describe('describeSample', () => {
  it('prints layers and order, and alignment and faces when asked', () => {
    const c = {
      ...emptyCounts(),
      layerPairs: 3,
      layerOk: 3,
      alignOk: 2,
      faceEnds: 4,
      faceOk: 1,
    }
    expect(describeSample('T', c, false)).toBe('layer 3/3 order 0/0  T')
    expect(describeSample('T', c, true)).toBe(
      'layer 3/3 order 0/0 align 2/3 faces 1/4  T',
    )
  })
})

describe('sample scope', () => {
  it('takes ascii and ER fork-fixes, and flowchart, state and ER sources', () => {
    expect(inScope('ascii-x')).toBe(true)
    expect(inScope('er-ascii-x')).toBe(true)
    expect(inScope('class-x')).toBe(false)
    expect(isGraph('erDiagram\n A ||--o{ B : x')).toBe(true)
    expect(isGraph('stateDiagram-v2\n A --> B')).toBe(true)
    expect(isGraph('sequenceDiagram\n A->>B: hi')).toBe(false)
  })
})

describe('ER measure', () => {
  const src = `erDiagram
  A ||--o{ B : x
  A ||--o{ C : y
  A ||--o{ D : z`

  it('reads entity boxes off drawn text by label', () => {
    const text = '┌───┐ ┌───┐\n│ A │ │ B │\n└───┘ └───┘'
    const s = readErText(text, { A: 'A', B: 'B', Z: 'Z' })
    expect(Object.keys(s)).toEqual(['A', 'B'])
    expect(s.A!.main).toBe(0)
    expect(s.B!.cross).toBeGreaterThan(s.A!.cross)
  })

  it('ignores a border with no row under it and a repeated label', () => {
    const text = '┌───┐ ┌───┐\n│ A │ │ A │\n└───┘ └───┘\n┌───┐'
    const s = readErText(text, { A: 'A' })
    expect(Object.keys(s)).toEqual(['A'])
    expect(s.A!.cross).toBeLessThan(5)
  })

  it('scores a fan-out as exact, with layers and order counted', () => {
    const c = measureSample(src)
    expect(isExact(c)).toBe(true)
    expect(c.layerPairs).toBe(6)
    expect(c.orderPairs).toBe(3)
  })

  it('fails when the grid is fed an ER order swapped against ELK', () => {
    const swap = (h: AsciiLayoutHints): AsciiLayoutHints => {
      const nodes = new Map(h.nodes)
      for (const [id, n] of h.nodes)
        nodes.set(id, { ...n, order: -n.order, cross: -n.cross })
      return { ...h, nodes }
    }
    const c = measureEr(src, swap)
    expect(c.layerOk).toBe(c.layerPairs)
    expect(c.orderOk).toBeLessThan(c.orderPairs)
    expect(isExact(c)).toBe(false)
  })

  it('measures nothing for a side-by-side direction', () => {
    expect(
      measureEr(src.replace('erDiagram', 'erDiagram\n  direction LR')),
    ).toEqual(emptyCounts())
  })
})

describe('compareRealBends (#3234)', () => {
  const P = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }))
  const hint = (from: string, to: string, index = 0) => ({
    index,
    from,
    to,
    start: { face: 'R' as const, order: 0 },
    end: { face: 'L' as const, order: 0 },
  })
  const grid = (from: string, to: string, pts: ReturnType<typeof P>) => ({
    from,
    to,
    start: [],
    end: [],
    arrows: 1,
    runs: runsOf(pts, true),
  })
  const hints = (...e: ReturnType<typeof hint>[]): AsciiLayoutHints => ({
    nodes: new Map(),
    edges: e,
  })
  // Issue's route: rise 59 at 0.1, drop 85 at 0.9 (U shape, LR).
  const U = P([0, 84], [20, 84], [20, 25], [200, 25], [200, 110], [220, 110])
  const Z = (at: number) => P([0, 0], [at, 0], [at, 50], [100, 50])

  it('reads the drop of a U, not the rise, from both sides', () => {
    const rise = P(
      [0, 84],
      [20, 84],
      [20, 25],
      [200, 25],
      [200, 110],
      [220, 110],
    )
    const dropLonger = runsOf(U, true)!
    expect(dropLonger.map((r) => r.len)).toEqual([59, 85])
    // A drawing whose longest run is the rise still answers for the drop.
    const drawn = runsOf(
      P([0, 0], [20, 0], [20, 90], [200, 90], [200, 100], [220, 100]),
      true,
    )!
    expect(sameRun(dropLonger, drawn).at).toBeCloseTo(0.91, 1)
    expect(rise).toBeTruthy()
  })

  it('scores sides against the real route, middle needs the middle', () => {
    const c = compareRealBends(
      [grid('A', 'B', Z(80)), grid('C', 'D', Z(20)), grid('E', 'F', Z(50))],
      hints(hint('A', 'B', 0), hint('C', 'D', 1), hint('E', 'F', 2)),
      [Z(90), Z(90), Z(50)],
      true,
    )
    expect(c).toMatchObject({ realBends: 3, realBendOk: 2 })
    const mid = compareRealBends(
      [grid('A', 'B', Z(80))],
      hints(hint('A', 'B')),
      [Z(50)],
      true,
    )
    expect(mid).toMatchObject({ realBends: 1, realBendOk: 0 })
  })

  it('skips self-loops and edges real has no route for', () => {
    const c = compareRealBends(
      [grid('A', 'A', Z(80)), grid('B', 'C', Z(80))],
      hints(hint('A', 'A', 0), hint('B', 'C', 1)),
      [Z(80)],
      true,
    )
    expect(c.realBends).toBe(0)
  })

  // Real mermaid's edges as `oracleLayout` returns them, in source order.
  const real = (from: string, to: string, pts: ReturnType<typeof P>) => ({
    id: `L_${from}_${to}_0`,
    from,
    to,
    pts: pts.map(({ x, y }): [number, number] => [x, y]),
  })

  it('pairs a hint with the real edge of its own nodes when a self-loop is declared first', () => {
    // `A --> A`, `A --> B`, `B --> C`: the provider lists the loop last, mermaid
    // emits it first, so by position every route was the one before it.
    const layoutOrder = hints(
      hint('A', 'B', 0),
      hint('B', 'C', 1),
      hint('A', 'A', 2),
    )
    const sourceOrder = [
      real('A', 'A', U),
      real('A', 'B', Z(90)),
      real('B', 'C', Z(10)),
    ]
    const routes = routesByHint(layoutOrder, sourceOrder)
    expect(routes).toEqual([Z(90), Z(10), U])
    const misses: string[] = []
    const c = compareRealBends(
      [grid('A', 'A', U), grid('A', 'B', Z(80)), grid('B', 'C', Z(20))],
      layoutOrder,
      routes,
      true,
      misses,
    )
    expect(c).toMatchObject({ realBends: 2, realBendOk: 2 })
    expect(misses).toEqual([])
  })

  it('pairs an ordinary graph as it did by position', () => {
    const inOrder = hints(
      hint('A', 'B', 0),
      hint('C', 'D', 1),
      hint('E', 'F', 2),
    )
    const routes = [Z(90), Z(20), Z(50)]
    expect(
      routesByHint(inOrder, [
        real('A', 'B', routes[0]!),
        real('C', 'D', routes[1]!),
        real('E', 'F', routes[2]!),
      ]),
    ).toEqual(routes)
  })

  it('pairs duplicates of one pair in order, and leaves a hint with no real edge without a route', () => {
    const dup = hints(hint('A', 'B', 0), hint('A', 'B', 1), hint('B', 'C', 2))
    expect(
      routesByHint(dup, [real('A', 'B', Z(10)), real('A', 'B', Z(90))]),
    ).toEqual([Z(10), Z(90), undefined])
  })

  it('names a real edge by the parsed edge at its position when its id does not', () => {
    const parsed = [
      { source: 'Producer', target: 'Broker' },
      { source: 'a_b', target: 'c' },
      { source: 'X', target: 'Y' },
      { source: 'P', target: 'Q' },
    ]
    const ends = realEnds(
      [
        // An edge with an id of its own (`e1@-->`): no endpoints in it.
        { id: 'e1', from: '?', to: '?' },
        // A node id with `_`: the id splits in the wrong place.
        { id: 'L_a_b_c_0', from: 'a', to: 'b_c' },
        // An id that reads as another pair keeps what it says.
        { id: 'L_M_N_0', from: 'M', to: 'N' },
        // Hyphen-separated ids (older mermaid) spell the parsed edge too.
        { id: 'L-P-Q-0', from: 'P', to: 'Q' },
        // Past the parsed edges: as read.
        { id: 'L_S_T_0', from: 'S', to: 'T' },
      ],
      parsed,
    )
    expect(ends.map((e) => `${e.from}>${e.to}`)).toEqual([
      'Producer>Broker',
      'a_b>c',
      'M>N',
      'P>Q',
      'S>T',
    ])
  })
})

describe('realBendLine and measureRealBends (#3234)', () => {
  const session = { close: async () => {} } as never
  const flow = 'flowchart LR\n  A --> B\n  A --> C\n  A --> D'
  // A Z bending at 0.9 of the gap, whatever the sample.
  const oracle = (async () => ({
    dir: 'LR',
    nodes: [],
    edges: ['B', 'C', 'D'].map((to) => ({
      id: to,
      from: 'A',
      to,
      pts: [
        [0, 0],
        [90, 0],
        [90, 50],
        [100, 50],
      ] as [number, number][],
    })),
  })) as never

  it('says SKIPPED, with the reason, when the real session cannot start', async () => {
    const line = await realBendLine(
      [{ title: 't', source: flow }],
      async () => {
        throw new Error('no chromium')
      },
    )
    expect(line).toMatch(/^bend sides \(real\) SKIPPED: .*no chromium/)
  })

  it('scores flowcharts against the real route and leaves other diagrams out', async () => {
    const c = await measureRealBends(flow, session, 'x', [], oracle)
    expect(c.unscored).toBe(0)
    expect(c.realBends).toBeGreaterThan(0)
    const line = await realBendLine(
      [
        { title: 'f', source: flow },
        { title: 's', source: 'stateDiagram-v2\n  [*] --> A' },
      ],
      async () => session,
      oracle,
    )
    expect(line).toContain('mermaid@12.3.0')
    expect(line).toMatch(/ \d\/\d \(\d+\.\d%\)$/)
    expect(line).not.toContain('UNSCORED')
  })

  it('scores a graph the same with a self-loop declared first (routes paired by edge, not position)', async () => {
    const plain = await measureRealBends(flow, session, 'x', [], oracle)
    // The loop comes first in mermaid, as declared; the provider lists it last.
    const loopFirst = 'flowchart LR\n  A --> A\n  A --> B\n  A --> C\n  A --> D'
    const withLoop = (async () => {
      const base = await (oracle as () => Promise<{ edges: object[] }>)()
      return {
        ...base,
        edges: [
          {
            id: 'L_A_A_0',
            from: 'A',
            to: 'A',
            // A hook: its runs lie at the very start and end, on the other
            // side of the middle from the Zs' 0.9.
            pts: [
              [0, 0],
              [0, 30],
              [10, 30],
              [10, 0],
            ],
          },
          ...base.edges,
        ],
      }
    }) as never
    const misses: string[] = []
    const c = await measureRealBends(loopFirst, session, 'x', misses, withLoop)
    expect(c.unscored).toBe(0)
    expect(c.realBends).toBe(plain.realBends)
    expect(c.realBendOk).toBe(plain.realBendOk)
  })

  it('shows samples that fail to render and edges without a real route', async () => {
    const failing = (async () => {
      throw new Error('boom')
    }) as never
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const line = await realBendLine(
      [{ title: 'f', source: flow }],
      async () => session,
      failing,
    )
    quiet.mockRestore()
    expect(line).toContain('1 samples failed to render')
    const empty = (async () => ({ dir: 'LR', nodes: [], edges: [] })) as never
    const c = await measureRealBends(flow, session, 'x', [], empty)
    expect(c).toMatchObject({ realBends: 0, unscored: 3 })
  })
})

describe('real-bend branches (#3234)', () => {
  const P = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }))
  it('has no run for a route with no flow span, and picks the first run when real is longest there', () => {
    expect(runsOf(P([0, 0], [0, 50]), true)).toBeUndefined()
    const real = runsOf(
      P([0, 0], [10, 0], [10, 90], [50, 90], [50, 20], [60, 20]),
      true,
    )!
    const drawn = runsOf(
      P([0, 0], [20, 0], [20, 10], [40, 10], [40, 30], [60, 30]),
      true,
    )!
    expect(sameRun(real, drawn)).toBe(drawn[0])
  })
  it('skips a hint with no drawn edge, and reads a U route and a vertical flow', () => {
    const hints: AsciiLayoutHints = {
      nodes: new Map(),
      edges: [
        {
          index: 0,
          from: 'X',
          to: 'Y',
          start: { face: 'B', order: 0 },
          end: { face: 'T', order: 0 },
        },
      ],
    }
    expect(
      compareRealBends([], hints, [P([0, 0], [10, 0])], true).realBends,
    ).toBe(0)
    const u = P([0, 0], [10, 0], [10, 90], [50, 90], [50, 20], [60, 20])
    const grid = [
      {
        from: 'X',
        to: 'Y',
        start: [],
        end: [],
        arrows: 1,
        runs: runsOf(u, false),
      },
    ]
    expect(compareRealBends(grid, hints, [u], false).realBends).toBe(1)
  })
})

describe('measureRealBends directions (#3234)', () => {
  it.each(['RL', 'TD'])('reads %s flow', async (dir) => {
    const oracle = (async () => ({ dir, nodes: [], edges: [] })) as never
    const c = await measureRealBends(
      `flowchart ${dir}\n  A --> B`,
      { close: async () => {} } as never,
      'x',
      [],
      oracle,
    )
    expect(c.unscored).toBe(1)
  })
})

describe('measures against mermaid itself (#3346, #3269)', () => {
  const P = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }))
  const edge = (
    from: string,
    to: string,
    pts: ReturnType<typeof P>,
    extra: object = {},
  ) => ({ from, to, start: [], end: [], arrows: 1, pts, ...extra })
  // Three strokes from a decision to one node and a self-loop: two of them leave on the same cells.
  const STACKED =
    'flowchart TD\n  n0{"5y4fo4"}\n  n1["VU4X4"]\n  n0 -->|1337X| n1\n  n0 -.-> n1\n  n0 -->|119| n1\n  n0 ---|A3tsB2| n0'
  // Two crossings of mixed line styles, drawn with no `┼`.
  const CROSSED =
    'flowchart TD\n  n0(["Y"])\n  n1(["WA7"])\n  n2["ref"]\n  n1 ==>|O6| n0\n  n2 -.->|MKB08Y| n0\n  n0 --> n1\n  n0 ---|9B56kR8| n1\n  n1 --- n2\n  n1 --- n2\n  n0 ==>|IJaKv8| n2'
  // #3346 case 1: `lb3└`.
  const CORNER =
    'flowchart TD\n  n0("ref")\n  n1("32Bc")\n  n2(["evQ37"])\n  n0 -->|t| n0\n  n2 -.->|lb3| n0\n  n0 -.-> n1\n  n2 ==> n1'

  it('leaves a run under the minimum out, so a sub-pixel jog is no bend', () => {
    const jog = P([0, 0], [0, 80], [0.3, 80], [0.3, 100])
    expect(runsOf(jog, false)).toHaveLength(1)
    expect(runsOf(jog, false, MIN_REAL_RUN)).toBeUndefined()
    expect(
      runsOf(P([0, 0], [0, 50], [8, 50], [8, 100]), false, MIN_REAL_RUN),
    ).toHaveLength(1)
  })

  it('counts a crossing and a stacked run from the paths, not the glyphs', () => {
    const h = edge('A', 'B', P([0, 5], [10, 5]))
    const v = edge('C', 'D', P([5, 0], [5, 10]))
    expect(drawnGeometry([h, v])).toEqual({ crossings: 1, stacked: 0 })
    // A T (one path ends on the other) is no crossing.
    expect(
      drawnGeometry([h, edge('C', 'D', P([5, 5], [5, 10]))]).crossings,
    ).toBe(0)
    const over = edge('A', 'C', P([2, 5], [6, 5], [6, 9]))
    expect(drawnGeometry([h, over])).toEqual({ crossings: 0, stacked: 1 })
    // Stacked along a column too; end to end is not stacked.
    expect(drawnGeometry([v, edge('E', 'F', P([5, 3], [5, 7]))]).stacked).toBe(
      1,
    )
    expect(
      drawnGeometry([h, edge('B', 'E', P([10, 5], [20, 5]))]).stacked,
    ).toBe(0)
  })

  it('takes no stroke from an invisible link, and no label from a frame title', () => {
    const grid = readGrid('flowchart TD\n  A ~~~ B\n  A --> B')
    expect(grid.edges.map((e) => e.pts === undefined)).toEqual([true, false])
    expect(drawnGeometry(grid.edges).stacked).toBe(0)
    const frames =
      'flowchart TD\n  subgraph S[Two words]\n    a\n  end\n  subgraph T\n    b\n  end'
    expect(readGrid(frames).labels).toEqual([])
    expect(readGrid(`${frames}\n  a -->|yes| b`).labels).toHaveLength(1)
  })

  it('does not let a sub-pixel jog of mermaid reach over the next route', () => {
    const jog = P([0, 0], [0, 10], [0.3, 10], [0.3, 20])
    expect(routeCrossings([jog, P([0.8, 0], [0.8, 20])])).toBe(0)
    // A last leg under two pixels is halved, not turned over.
    expect(
      routeCrossings([P([0, 0], [0, 10], [0.6, 10]), P([-0.2, 0], [-0.2, 20])]),
    ).toBe(0)
  })

  it('tells an edge hidden along its whole length from one that shares a stretch', () => {
    const long = edge('A', 'B', P([0, 5], [20, 5]))
    const under = edge('C', 'D', P([3, 5], [9, 5]))
    expect(hiddenEdges([long, under])).toBe(1)
    // One cell in the open is enough to be seen.
    const leaves = edge('C', 'D', P([3, 5], [9, 5], [9, 6]))
    expect(hiddenEdges([long, leaves])).toBe(0)
    expect(drawnGeometry([long, leaves]).stacked).toBe(1)
    // Two of the same cells hide each other, and two may hide a third between them.
    expect(hiddenEdges([under, { ...under, to: 'E' }])).toBe(2)
    const halves = [
      edge('A', 'B', P([0, 5], [6, 5])),
      edge('E', 'F', P([7, 5], [20, 5])),
    ]
    expect(hiddenEdges([...halves, under])).toBe(1)
    // Not in one bundle, not a self-loop, not an edge that is not drawn.
    const b = { bundle: 'fan-in:B' }
    expect(
      hiddenEdges([
        { ...long, ...b },
        { ...under, ...b },
      ]),
    ).toBe(0)
    expect(hiddenEdges([long, edge('C', 'C', P([3, 5], [9, 5]))])).toBe(0)
    expect(hiddenEdges([long, { ...under, pts: undefined }])).toBe(0)
    expect(hiddenEdges([long, edge('C', 'D', [])])).toBe(0)
  })

  it('counts a crossing at a point in the middle of a run', () => {
    const h = edge('A', 'B', P([0, 5], [5, 5], [10, 5]))
    const v = edge('C', 'D', P([5, 0], [5, 5], [5, 10]))
    expect(drawnGeometry([h, v])).toEqual({ crossings: 1, stacked: 0 })
    // A run that turns back is two runs, not one.
    const back = edge('A', 'B', P([0, 5], [8, 5], [3, 5]))
    expect(drawnGeometry([back, v]).crossings).toBe(1)
  })

  it('starts a frame exit on the wall, so a run under the wall crosses it', () => {
    const r = { minX: 0, minY: 0, maxX: 10, maxY: 10 }
    expect(fromWall(P([4, 11], [4, 20]), r)).toEqual(
      P([4, 10], [4, 11], [4, 20]),
    )
    expect(fromWall(P([11, 4], [20, 4]), r)[0]).toEqual({ x: 10, y: 4 })
    // On the wall, a cell further off, or off a corner: as it is.
    for (const pts of [
      P([4, 10], [4, 20]),
      P([4, 12], [4, 20]),
      P([11, 11], [20, 11]),
      [],
    ])
      expect(fromWall(pts, r)).toBe(pts)
    // `s365` of the corpus: the exit to C runs under the wall, past the one to D.
    const g = readGrid(
      'flowchart TD\n  subgraph S\n    a\n    b\n    a --> b\n  end\n  b -->|lab0| D\n  a -->|longer one1| E\n  S -->|x2| D\n  S -->|longer one3| E\n  S -->|one4<br/>two4| C',
    )
    const exits = g.edges.filter((e) => e.from === 'S')
    expect(exits.map((e) => e.pts![0]!.y)).toEqual([20, 20, 20])
  })

  it('leaves out self-loops, undrawn edges and the edges of one bundle', () => {
    const h = edge('A', 'B', P([0, 5], [10, 5]))
    const twin = edge('C', 'B', P([2, 5], [10, 5]))
    expect(
      drawnGeometry([
        { ...h, bundle: 'fan-in:B' },
        { ...twin, bundle: 'fan-in:B' },
      ]).stacked,
    ).toBe(0)
    expect(
      drawnGeometry([
        { ...h, bundle: 'fan-in:B' },
        { ...twin, bundle: 'fan-in:X' },
      ]).stacked,
    ).toBe(1)
    expect(drawnGeometry([h, edge('C', 'C', P([2, 5], [10, 5]))]).stacked).toBe(
      0,
    )
    expect(drawnGeometry([h, { ...twin, pts: undefined }]).stacked).toBe(0)
  })

  it('starts a path at its drawn cell: cut, moved sideways, or left alone', () => {
    const z = P([9, 8], [9, 11], [3, 11], [3, 25])
    expect(startAt(z, { x: 9, y: 10 })).toEqual(
      P([9, 10], [9, 11], [3, 11], [3, 25]),
    )
    // The moved leg meets the run where it reaches it, with no step back to the old corner.
    expect(startAt(z, { x: 6, y: 10 })).toEqual(
      P([6, 10], [6, 11], [3, 11], [3, 25]),
    )
    // A straight path drawn beside its line steps onto it at the leg's end.
    expect(startAt(P([4, 8], [4, 14], [4, 25]), { x: 3, y: 11 })).toEqual(
      P([3, 11], [3, 14], [4, 14], [4, 25]),
    )
    expect(startAt(P([16, 8], [16, 16]), { x: 15, y: 11 })).toEqual(
      P([15, 11], [15, 16]),
    )
    expect(startAt(P([0, 5], [9, 5]), { x: 3, y: 5 })).toEqual(
      P([3, 5], [9, 5]),
    )
    expect(startAt(z, { x: 9, y: 20 })).toBe(z)
    expect(startAt([], { x: 0, y: 0 })).toEqual([])
  })

  it.each(['TD', 'BT', 'LR', 'RL'])(
    'reads no stacked run into the hidden part of a frame exit (%s)',
    (dir) => {
      const src = `flowchart ${dir}\n  subgraph S\n    a\n  end\n  S -->|x0| C\n  S --> D`
      expect(drawnGeometry(readGrid(src).edges)).toEqual({
        crossings: 0,
        stacked: 0,
      })
    },
  )

  it('reads both off real renders', () => {
    expect(drawnGeometry(readGrid(STACKED).edges).stacked).toBe(1)
    const crossed = readGrid(CROSSED)
    expect(drawnGeometry(crossed.edges).crossings).toBe(2)
  })

  it('counts crossing routes of mermaid, not routes that share a port', () => {
    const a = P([0, 0], [0, 50], [100, 50], [100, 100])
    expect(routeCrossings([a, P([50, 0], [50, 100])])).toBe(1)
    // Any angle: a slanted route through the run.
    expect(routeCrossings([a, P([40, 0], [60, 100])])).toBe(1)
    expect(routeCrossings([a, P([0, 0], [-50, 100])])).toBe(0)
    expect(routeCrossings([a, P([200, 0], [200, 100])])).toBe(0)
  })

  it('flags a label against a corner on its row, and one over two strokes', () => {
    expect(labelProblems(readGrid(CORNER))).toEqual({ labels: 2, labelBad: 1 })
    expect(labelProblems(readGrid('flowchart TD\n  A -->|yes| B'))).toEqual({
      labels: 1,
      labelBad: 0,
    })
    const turn = edge('A', 'B', P([0, 0], [4, 0], [4, 5]))
    const rect = (x0: number, x1: number, y = 0) => ({ x0, x1, y0: y, y1: y })
    const spots = {}
    // Left of the corner, right of it, and clear of it.
    expect(
      labelProblems({ spots, edges: [turn], labels: [rect(1, 3)] }).labelBad,
    ).toBe(1)
    expect(
      labelProblems({ spots, edges: [turn], labels: [rect(5, 7)] }).labelBad,
    ).toBe(1)
    expect(
      labelProblems({ spots, edges: [turn], labels: [rect(0, 2)] }).labelBad,
    ).toBe(0)
    // A straight pass-through point is no corner; a second edge under the label is a problem.
    const line = edge('A', 'B', P([0, 0], [4, 0], [9, 0]))
    expect(
      labelProblems({ spots, edges: [line], labels: [rect(5, 7)] }).labelBad,
    ).toBe(0)
    const other = edge('C', 'D', P([6, -3], [6, 3]))
    expect(
      labelProblems({ spots, edges: [line, other], labels: [rect(5, 7)] }),
    ).toEqual({ labels: 1, labelBad: 1 })
    expect(labelProblems({ spots, edges: [] })).toEqual({
      labels: 0,
      labelBad: 0,
    })
  })

  it('counts label words missing from the text and arrowheads not drawn', async () => {
    expect(lostText(['ab', 'cd', undefined], 'x ab y cd', 2, 2)).toBe(0)
    expect(lostText(['ab', 'cd'], 'x ab y', 2, 1)).toBe(2)
    // A word inside a longer one is not drawn by it.
    expect(lostText(['ab', 'abcd'], 'x abcd', 0, 0)).toBe(1)
    expect(lostText(['ab', 'abcd'], '─ab─ abcd', 0, 0)).toBe(0)
    expect(lostText(['ab'], '│ abcd │', 0, 0, ['abcd'])).toBe(1)
    // Two labels drawn end to end touch, but neither is lost.
    expect(lostText(['ab', 'cd'], '─abcd─', 0, 0)).toBe(0)
    // A missing node label is not this measure's.
    expect(lostText(['ab'], 'ab', 0, 0, ['gone'])).toBe(0)
    // The same label twice needs two drawings; more arrowheads than edges is no gain.
    expect(lostText(['ab', 'ab'], 'x ab y', 1, 3)).toBe(1)
    // A label that wraps or breaks is looked for word by word.
    expect(
      lostText(['two words', 'a1<br/>b2'], 'two\nwords a1\nb2', 0, 0),
    ).toBe(0)
    expect(lostText(['two words', 'a1<br/>b2'], 'two a1', 0, 0)).toBe(2)
    // Tags, entities and icon names are not text.
    expect(
      lostText(['<b>bold</b> &amp; #35; fa:fa-car go'], 'bold & # go', 0, 0),
    ).toBe(0)
    expect(
      (
        await measureRealBends(
          'flowchart TD\n  A -->|yes| B',
          { close: async () => {} } as never,
          'x',
          [],
          (async () => ({ dir: 'TD', nodes: [], edges: [] })) as never,
        )
      ).lostText,
    ).toBe(0)
  })

  it('reads the side a self-loop hangs on from its legs, also on a decision', () => {
    // mermaid@12.3.0: a box's hook on the left, its first point doubled.
    expect(
      hookSides(P([413, 310], [413, 310], [393, 310], [393, 318], [413, 318])),
    ).toEqual(['L', 'L'])
    // A decision's outer hook in LR: ends on the left and right slants, hung on top.
    expect(
      hookSides(
        P([54, 153], [54, 108], [54, 40], [144, 40], [144, 108], [144, 153]),
      ),
    ).toEqual(['T', 'T'])
    expect(hookSides(P([9, 5], [20, 5], [20, 12], [5, 12], [5, 9]))).toEqual([
      'R',
      'B',
    ])
    expect(hookSides(P([1, 1], [1, 1]))).toBeUndefined()
  })

  it('scores a self-loop by that side, and by nothing else', async () => {
    const src = 'flowchart TD\n  A[box] --> A'
    const layout = (pts: [number, number][]) =>
      (async () => ({
        dir: 'TD',
        nodes: [{ id: 'A', x: 100, y: 40, w: 60, h: 40, label: 'box' }],
        edges: [{ id: 'L_A_A_0', from: 'A', to: 'A', pts }],
      })) as never
    const run = (pts: [number, number][]) =>
      measureRealBends(src, undefined as never, 'x', [], layout(pts))
    const left: [number, number][] = [
      [70, 36],
      [50, 36],
      [50, 44],
      [70, 44],
    ]
    expect(await run(left)).toMatchObject({
      realFaceEnds: 2,
      realFaceOk: 2,
      shapes: 0,
      portPairs: 0,
    })
    const right = left.map(([x, y]): [number, number] => [200 - x, y])
    expect(await run(right)).toMatchObject({ realFaceEnds: 2, realFaceOk: 0 })
  })

  it('counts a self-loop with no route of mermaid as unscored', async () => {
    const none = (async () => ({ dir: 'TD', nodes: [], edges: [] })) as never
    const c = await measureRealBends(
      'flowchart TD\n  A --> A',
      undefined as never,
      'x',
      [],
      none,
    )
    expect(c.unscored).toBe(1)
  })

  it('walks a slanted stroke under a label without running on', () => {
    const slant = edge('A', 'B', P([4, 22], [3, 24], [0, 24]))
    const other = edge('C', 'D', P([0, 23], [9, 23]))
    const at = { x0: 3, x1: 5, y0: 23, y1: 23 }
    expect(
      labelProblems({ spots: {}, edges: [slant, other], labels: [at] }),
    ).toEqual({ labels: 1, labelBad: 1 })
  })

  it('finds the wall a path leaves a frame by', () => {
    const r = { minX: 0, minY: 0, maxX: 10, maxY: 10 }
    const down = P([4, 5], [4, 20], [30, 20])
    expect(leaveFrame(down, r)).toEqual({
      face: 'B',
      cell: { x: 4, y: 10 },
      pts: P([4, 10], [4, 20], [30, 20]),
    })
    expect(leaveFrame(P([4, 5], [4, 7], [20, 7]), r)).toMatchObject({
      face: 'R',
      cell: { x: 10, y: 7 },
      pts: P([10, 7], [20, 7]),
    })
    expect(leaveFrame(P([4, 5], [4, -9]), r)!.face).toBe('T')
    expect(leaveFrame(P([4, 5], [-9, 5]), r)!.face).toBe('L')
    // A stroke whose first cell is already outside belongs to the wall beside it.
    const beside = P([4, 11], [4, 20])
    expect(leaveFrame(beside, r)).toEqual({
      face: 'B',
      cell: { x: 4, y: 11 },
      pts: beside,
    })
    expect(leaveFrame(P([1, 1], [5, 5]), r)).toBeUndefined()
    expect(leaveFrame([], r)).toBeUndefined()
  })

  describe('edges from and to a subgraph id', () => {
    const SRC = 'subgraph S\n    a\n  end\n  S --> C\n  S --> E\n  C -->|x2| S'
    const session = { close: async () => {} } as never
    // mermaid@12.3.0's own layout of it, TD.
    const layout = (pts: [number, number][][]) => ({
      dir: 'TD',
      nodes: [
        { id: 'a', x: 112, y: 87, w: 152, h: 48, label: 'a' },
        { id: 'C', x: 88, y: 287, w: 152, h: 48, label: 'C' },
        { id: 'E', x: 234, y: 199, w: 152, h: 48, label: 'E' },
      ],
      groups: [{ id: 'S', x: 112, y: 73.5, w: 200, h: 123 }],
      edges: (
        [
          ['S', 'C'],
          ['S', 'E'],
          ['C', 'S'],
        ] as const
      ).map(([from, to], i) => ({
        id: `L_${from}_${to}_0`,
        from,
        to,
        pts: pts[i]!,
      })),
    })
    const REAL: [number, number][][] = [
      [
        [67, 135],
        [67, 263],
      ],
      [
        [157, 135],
        [157, 155],
        [235, 155],
        [235, 175],
      ],
      [
        [111, 263],
        [111, 155],
        [112, 155],
        [112, 135],
      ],
    ]
    const score = async (l: object, src = `flowchart TD\n  ${SRC}`) =>
      measureRealBends(src, session, 'x', [], (async () => l) as never)

    it('reads the wall and its cell, un-mirrored, in every direction', () => {
      const walls = (['TD', 'BT', 'LR', 'RL'] as const).map((dir) =>
        readGrid(`flowchart ${dir}\n  ${SRC}`).edges.map((e) => [
          e.wall!.start?.face,
          e.wall!.end?.face,
        ]),
      )
      const side = { TD: 'B', BT: 'T', LR: 'R', RL: 'L' }
      ;(['TD', 'BT', 'LR', 'RL'] as const).forEach((dir, i) => {
        expect(walls[i]!.slice(0, 2)).toEqual([
          [side[dir], undefined],
          [side[dir], undefined],
        ])
        expect(walls[i]![2]![1]).toBeDefined()
      })
      // A graph without a frame edge has none.
      expect(readGrid('flowchart TD\n  A --> B').edges[0]!.wall).toBeUndefined()
    })

    it('scores faces, port order and shape of a frame edge, which need the frame', async () => {
      const c = await score(layout(REAL))
      expect(c).toMatchObject({ shapes: 3, realFaceEnds: 6 })
      // `C --> S` leaves C's side and enters S's side here; mermaid draws it face to face.
      expect(c.realFaceOk).toBe(4)
      // The two exits stand on the bottom wall in mermaid's order.
      expect(c).toMatchObject({ portPairs: 1, portOk: 1 })
      const { groups: _, ...noFrame } = layout(REAL)
      expect(await score(noFrame)).toMatchObject({ shapes: 0, realFaceEnds: 0 })
    })

    it('takes straight or bent from what shows outside the frame', async () => {
      // `S --> C` is routed with a bend inside the frame and drawn straight, as mermaid has it.
      const box = (id: string, y: number) => ({
        id,
        x: 300,
        y,
        w: 100,
        h: 40,
        label: id,
      })
      const c = await score(
        {
          dir: 'LR',
          nodes: [box('C', 50), box('D', 150)],
          groups: [{ id: 'S', x: 100, y: 60, w: 120, h: 80 }],
          edges: [
            {
              id: 'L_S_C_0',
              from: 'S',
              to: 'C',
              pts: [
                [160, 50],
                [250, 50],
              ],
            },
            {
              id: 'L_S_D_0',
              from: 'S',
              to: 'D',
              pts: [
                [160, 80],
                [200, 80],
                [200, 150],
                [250, 150],
              ],
            },
          ],
        },
        'flowchart LR\n  subgraph S\n    a\n  end\n  S --> C\n  S --> D',
      )
      expect(c).toMatchObject({ shapes: 2, shapeOk: 2 })
    })

    it('misses a wrong wall and two exits in the other order', async () => {
      const swapped = await score(layout([REAL[1]!, REAL[0]!, REAL[2]!]))
      expect(swapped).toMatchObject({ portPairs: 1, portOk: 0 })
      const side = await score(
        layout([
          [
            [212, 80],
            [300, 80],
            [300, 287],
            [164, 287],
          ],
          REAL[1]!,
          REAL[2]!,
        ]),
      )
      expect(side.realFaceOk).toBe(2)
    })
  })

  describe('compareReal', () => {
    const end = (face: 'T' | 'B' | 'L' | 'R', order = 0) => ({ face, order })
    const hint = (index: number, to: string, order: number) => ({
      index,
      from: 'A',
      to,
      start: end('B', order),
      end: end('T'),
    })
    const drawn = (to: string, x: number, bent: boolean) => ({
      from: 'A',
      to,
      start: ['B' as const],
      end: ['T' as const],
      arrows: 1,
      runs: bent ? [{ at: 0.5, len: 4 }] : undefined,
      path: JSON.stringify({ start: { x, y: 0 }, end: { x, y: 9 } }),
    })
    const real: AsciiLayoutHints = {
      nodes: new Map(),
      edges: [hint(0, 'B', 0), hint(1, 'C', 1)],
    }
    const straight = P([0, 0], [0, 100])
    const bent = P([0, 0], [0, 50], [40, 50], [40, 100])

    it('scores straight or bent, faces and the order of ends on a face', () => {
      const c = compareReal(
        [drawn('B', 3, false), drawn('C', 5, true)],
        real,
        [straight, bent],
        'TD',
      )
      expect(c).toMatchObject({
        shapes: 2,
        shapeOk: 2,
        realFaceEnds: 4,
        realFaceOk: 4,
        portPairs: 1,
        portOk: 1,
      })
    })

    it('misses a stroke drawn straight where mermaid bends, a swapped pair and a shared cell', () => {
      const swapped = compareReal(
        [drawn('B', 5, false), drawn('C', 3, false)],
        real,
        [straight, bent],
        'TD',
      )
      expect(swapped).toMatchObject({ shapeOk: 1, portPairs: 1, portOk: 0 })
      const merged = compareReal(
        [drawn('B', 4, false), drawn('C', 4, true)],
        real,
        [straight, bent],
        'TD',
      )
      expect(merged).toMatchObject({ shapeOk: 2, portOk: 0 })
    })

    it('reads the drawn order mirrored in RL (and along a side face in BT)', () => {
      const cells = [drawn('B', 5, false), drawn('C', 3, true)]
      expect(compareReal(cells, real, [straight, bent], 'RL').portOk).toBe(1)
      expect(compareReal(cells, real, [straight, bent], 'BT').portOk).toBe(0)
      const side: AsciiLayoutHints = {
        nodes: new Map(),
        edges: real.edges.map((h) => ({
          ...h,
          start: end('R', h.start.order),
        })),
      }
      const rows = [5, 3].map((y, i) => ({
        ...drawn(i ? 'C' : 'B', 0, false),
        start: ['R' as const],
        path: JSON.stringify({ start: { x: 0, y }, end: { x: 9, y } }),
      }))
      expect(compareReal(rows, side, [straight, bent], 'BT').portOk).toBe(1)
      expect(compareReal(rows, side, [straight, bent], 'TD').portOk).toBe(0)
    })

    it('counts a wrong face, and skips loops, undrawn edges, missing routes and unread ends', () => {
      const wrong = { ...drawn('B', 3, false), start: ['R' as const] }
      const c = compareReal(
        [wrong, { ...drawn('C', 5, true), path: undefined }],
        {
          nodes: new Map(),
          edges: [
            ...real.edges,
            { ...hint(2, 'A', 2), from: 'A' },
            hint(3, 'Z', 3),
          ],
        },
        [straight, undefined],
        'TD',
      )
      expect(c).toMatchObject({
        shapes: 1,
        realFaceEnds: 4,
        realFaceOk: 3,
        portPairs: 0,
      })
    })
  })

  describe('measureRealBends and realLines', () => {
    const session = { close: async () => {} } as never
    const src = 'flowchart TD\n  A --> B\n  A -.-> C\n  B --> D'
    // mermaid's layout for it: B and C under A behind a Z each, D under B with a 0.3px jog.
    const box = (id: string, x: number, y: number) => ({
      id,
      x,
      y,
      w: 60,
      h: 40,
      label: id,
    })
    const oracle = (async () => ({
      dir: 'TD',
      nodes: [
        box('A', 100, 20),
        box('B', 20, 200),
        box('C', 180, 200),
        box('D', 20, 380),
      ],
      edges: [
        {
          id: 'L_A_B_0',
          from: 'A',
          to: 'B',
          pts: [
            [90, 40],
            [90, 110],
            [20, 110],
            [20, 180],
          ],
        },
        {
          id: 'L_A_C_0',
          from: 'A',
          to: 'C',
          pts: [
            [110, 40],
            [110, 110],
            [180, 110],
            [180, 180],
          ],
        },
        {
          id: 'L_B_D_0',
          from: 'B',
          to: 'D',
          pts: [
            [20, 220],
            [20, 330],
            [20.3, 330],
            [20.3, 360],
          ],
        },
      ],
    })) as never

    it('scores a sub-pixel jog as a straight stroke, not as a bend', async () => {
      const c = await measureRealBends(src, session, 'x', [], oracle)
      expect(c).toMatchObject({
        unscored: 0,
        // The two Zs are scored as bends; the jog is a straight stroke, as drawn.
        realBends: 2,
        shapes: 3,
        shapeOk: 3,
        realFaceEnds: 6,
        realFaceOk: 6,
        portPairs: 1,
        portOk: 1,
        crossings: 0,
        realCrossings: 0,
        stacked: 0,
        labels: 0,
      })
    })

    it('prints the bend line first, then one line per measure', async () => {
      const lines = await realLines(
        [{ title: 't', source: src }],
        async () => session,
        oracle,
      )
      expect(lines).toHaveLength(8)
      expect(lines[0]).toBe(
        await realBendLine(
          [{ title: 't', source: src }],
          async () => session,
          oracle,
        ),
      )
      expect(lines[1]).toMatch(
        /^straight or bent \(real, runs of 8px or more\) 3\/3 /,
      )
      expect(lines[2]).toMatch(/^edge-end faces \(real\) 6\/6 /)
      expect(lines[3]).toMatch(/^port order .* 1\/1 /)
      expect(lines[4]).toBe(
        'path crossings (pairs of edges): drawn 0, mermaid 0, 0 samples above mermaid',
      )
      expect(lines[5]).toBe(
        'stacked runs (two edges on the same cells): 0 pairs in 0 samples, 0 edges hidden whole',
      )
      expect(lines[6]).toBe(
        'edge labels against a corner or over two strokes: 0 of 0',
      )
      expect(lines[7]).toBe('text lost (words of edge labels, arrowheads): 0')
    })

    it('counts the samples above mermaid and the samples with a stacked run', async () => {
      const none = (async () => ({ dir: 'TD', nodes: [], edges: [] })) as never
      const lines = await realLines(
        [
          { title: 'crossed', source: CROSSED },
          { title: 'stacked', source: STACKED },
        ],
        async () => session,
        none,
      )
      expect(lines[4]).toContain('drawn 2, mermaid 0, 1 samples above mermaid')
      expect(lines[5]).toContain('1 pairs in 1 samples')
    })

    it('is the one SKIPPED line without a session', async () => {
      const lines = await realLines([{ title: 't', source: src }], async () => {
        throw new Error('no chromium')
      })
      expect(lines).toHaveLength(1)
    })
  })
})

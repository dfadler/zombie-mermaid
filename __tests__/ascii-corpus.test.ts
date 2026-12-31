import { describe, expect, it } from 'vitest'
import {
  CLASSES,
  compareScores,
  corpus,
  farther,
  scoreOf,
  slim,
} from '../scripts/lib/ascii-corpus.ts'
import {
  emptyCounts,
  emptyRealCounts,
  measureRealBends,
} from '../scripts/lib/ascii-topology.ts'

// Classes in order: lost, stacked, crossings, faces, ports, shape, side, labels.
const score = (o: Partial<Record<(typeof CLASSES)[number], number>> = {}) =>
  CLASSES.map((c) => o[c] ?? 0)

describe('farther (corpus check)', () => {
  it('is not farther when nothing moved or something only got better', () => {
    expect(farther(score({ faces: 2 }), score({ faces: 2 }))).toBe(false)
    expect(farther(score({ faces: 2, labels: 1 }), score({ faces: 1 }))).toBe(
      false,
    )
  })

  it('is farther when a class gets worse with nothing gained in it or above it', () => {
    expect(farther(score(), score({ crossings: 1 }))).toBe(true)
    // Better only in a less severe class does not pay for it.
    expect(farther(score({ labels: 3 }), score({ crossings: 1 }))).toBe(true)
    expect(farther(score({ side: 1 }), score({ shape: 1 }))).toBe(true)
  })

  it('takes a hidden edge traded for a visible crossing as closer, and the reverse as farther', () => {
    expect(farther(score({ stacked: 1 }), score({ crossings: 2 }))).toBe(false)
    expect(farther(score({ crossings: 2 }), score({ stacked: 1 }))).toBe(true)
  })

  it('lets a gain in a more severe class pay for a label', () => {
    expect(
      farther(score({ crossings: 4 }), score({ crossings: 2, labels: 1 })),
    ).toBe(false)
    // Lost text is the most severe class: nothing pays for it.
    expect(farther(score({ stacked: 3 }), score({ lost: 1 }))).toBe(true)
  })
})

describe('compareScores', () => {
  it('lists moved renders by verdict, names the classes, and flags renders on one side only', () => {
    const v = compareScores(
      {
        a: score(),
        b: score({ stacked: 1 }),
        c: score({ faces: 1 }),
        gone: score(),
      },
      {
        a: score({ ports: 1 }),
        b: score({ crossings: 1 }),
        c: score({ faces: 1 }),
        added: score(),
      },
    )
    expect(v.farther).toEqual(['a: ports 0->1'])
    expect(v.closer).toEqual(['b: stacked 1->0, crossings 0->1'])
    expect(v.unmatched.sort()).toEqual(['added', 'gone'])
  })
})

describe('scoreOf', () => {
  it('turns counts into misses per class, crossings as the excess over mermaid', () => {
    const c = {
      ...emptyCounts(),
      ...emptyRealCounts(),
      lostText: 1,
      stacked: 2,
      crossings: 5,
      realCrossings: 2,
      realFaceEnds: 6,
      realFaceOk: 5,
      portPairs: 4,
      portOk: 2,
      shapes: 3,
      shapeOk: 3,
      realBends: 2,
      realBendOk: 1,
      labelBad: 1,
    }
    expect(scoreOf(c)).toEqual([1, 2, 3, 1, 2, 0, 1, 1])
    // Fewer crossings than mermaid is not a negative miss.
    expect(scoreOf({ ...c, crossings: 1 })[2]).toBe(0)
  })
})

describe('corpus', () => {
  it('samples the property generator by seed, each source in TD and LR, the same every time', () => {
    const a = corpus([3, 4], 5)
    expect(a).toHaveLength(20)
    expect(a.map((e) => e.key).slice(0, 3)).toEqual([
      '3:0:TD',
      '3:0:LR',
      '3:1:TD',
    ])
    expect(a[0]!.source).toMatch(/^flowchart TD\n/)
    expect(a[1]!.source).toMatch(/^flowchart LR\n/)
    expect(a[1]!.source.split('\n').slice(1)).toEqual(
      a[0]!.source.split('\n').slice(1),
    )
    expect(corpus([3, 4], 5)).toEqual(a)
    expect(corpus([4], 5)).toEqual(a.slice(10))
  })
})

describe('slim', () => {
  const layout = {
    dir: 'TD',
    nodes: [
      { id: 'A', x: 100.04, y: 20, w: 60, h: 40, label: 'A' },
      { id: 'B', x: 100.26, y: 200, w: 60, h: 40, label: 'B', lines: ['B'] },
    ],
    edges: [
      {
        id: 'L_A_B_0',
        from: 'A',
        to: 'B',
        label: 'x',
        pts: [
          [100.04, 40],
          [100.26, 180.333],
        ] as [number, number][],
      },
    ],
  }

  it('keeps ids, boxes and routes to a tenth of a pixel and drops the rest', () => {
    expect(slim(layout)).toEqual({
      dir: 'TD',
      nodes: [
        { id: 'A', x: 100, y: 20, w: 60, h: 40, label: '' },
        { id: 'B', x: 100.3, y: 200, w: 60, h: 40, label: '' },
      ],
      edges: [
        {
          id: 'L_A_B_0',
          from: 'A',
          to: 'B',
          pts: [
            [100, 40],
            [100.3, 180.3],
          ],
        },
      ],
    })
  })

  it('scores the same from the cached layout as from the full one', async () => {
    const src = 'flowchart TD\n  A --> B'
    const run = (l: typeof layout) =>
      measureRealBends(src, undefined as never, 'x', [], async () => l as never)
    expect(scoreOf(await run(slim(layout) as never))).toEqual(
      scoreOf(await run(layout)),
    )
  })
})

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  CLASSES,
  compareScores,
  corpus,
  farther,
  runCorpus,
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

  it('keeps the frames, which the faces of a frame edge are read from', () => {
    const groups = [{ id: 'S', x: 1.04, y: 2.26, w: 3, h: 4 }]
    expect(slim({ ...layout, groups }).groups).toEqual([
      { id: 'S', x: 1, y: 2.3, w: 3, h: 4 },
    ])
    expect(slim(layout)).not.toHaveProperty('groups')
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

describe('runCorpus', () => {
  const dir = mkdtempSync(join(tmpdir(), 'corpus-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const base = ['--dir', dir, '--seeds', '8-8', '--runs', '8']
  const run = async (...flags: string[]) => {
    const lines: string[] = []
    const code = await runCorpus([...base, ...flags], {
      start: async () => ({ close: async () => {} }) as never,
      // No nodes and no routes: only what the drawing alone shows is scored.
      oracle: (async () => ({ dir: 'TD', nodes: [], edges: [] })) as never,
      log: (l) => lines.push(l),
    })
    return { code, lines }
  }
  const baseline = join(dir, 'baseline.json')
  const edit = (f: (b: Record<string, number[]>) => void) => {
    const b = JSON.parse(readFileSync(baseline, 'utf8')) as Record<
      string,
      number[]
    >
    f(b)
    writeFileSync(baseline, JSON.stringify(b))
  }

  it('stops with 2 when the layouts or the baseline are missing', async () => {
    const none = await run()
    expect(none.code).toBe(2)
    expect(none.lines.at(-1)).toContain('run with --refresh-mermaid first')
    const noBase = await run('--refresh-mermaid')
    expect(noBase.code).toBe(2)
    expect(noBase.lines[0]).toContain('mermaid layouts: 16 written')
    expect(noBase.lines.at(-1)).toContain('run with --update')
  })

  it('writes a baseline, then passes against it with no browser', async () => {
    const made = await run('--update')
    expect(made.code).toBe(0)
    expect(made.lines[0]).toMatch(
      /^16 renders scored\. .*lost \d+ in \d+; stacked /,
    )
    expect(
      Object.keys(JSON.parse(readFileSync(baseline, 'utf8'))),
    ).toHaveLength(16)
    const again = await runCorpus(base, {
      start: async () => {
        throw new Error('no browser is started')
      },
      log: () => {},
    })
    expect(again).toBe(0)
  })

  it('fails with the render named when one is farther, and offers --update when some are only closer', async () => {
    // The baseline says the first render had one more stacked run: it is closer now.
    edit((b) => {
      b['8:0:TD']![1]! += 1
    })
    const closer = await run()
    expect(closer.code).toBe(0)
    expect(
      closer.lines.some((l) => /^closer {2}8:0:TD: stacked \d+->\d+$/.test(l)),
    ).toBe(true)
    expect(closer.lines.at(-1)).toContain('closer 1, farther 0')
    expect(closer.lines.at(-1)).toContain('--update')
    // The baseline says another render had one stacked run fewer: it is farther now.
    await run('--update')
    edit((b) => {
      b['8:6:TD'] = b['8:6:TD']!.map((n, i) => (i === 1 ? n - 1 : n))
    })
    const farther = await run()
    expect(farther.code).toBe(1)
    expect(
      farther.lines.some((l) => /^FARTHER 8:6:TD: stacked -?\d+->\d+/.test(l)),
    ).toBe(true)
    expect(farther.lines.at(-1)).not.toContain('--update')
  })

  it('fails on a render the baseline does not have, and on one with no cached layout', async () => {
    await run('--update')
    edit((b) => {
      delete b['8:0:TD']
    })
    const unmatched = await run()
    expect(unmatched.code).toBe(1)
    expect(unmatched.lines).toContain('UNMATCHED 8:0:TD')
    await run('--update')
    const layouts = join(dir, 'mermaid-layouts.json')
    const l = JSON.parse(readFileSync(layouts, 'utf8')) as Record<
      string,
      object
    >
    delete l['8:1:LR']
    l['8:2:TD'] = { dir: 'TD' }
    writeFileSync(layouts, JSON.stringify(l))
    const unscored = await run()
    expect(unscored.code).toBe(1)
    expect(unscored.lines).toContain(
      'NOT SCORED 8:1:LR: no cached mermaid layout (run --refresh-mermaid)',
    )
    expect(
      unscored.lines.some((l) => l.startsWith('NOT SCORED 8:2:TD: ')),
    ).toBe(true)
    expect((await run('--update')).code).toBe(1)
  })
})

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { parseMermaid } from '@zombie-mermaid/mermaid-parser'
import {
  type Baseline,
  CLASSES,
  compareScores,
  corpus,
  farther,
  readBaseline,
  renders,
  runCorpus,
  scoreOf,
  slim,
  writeBaseline,
} from '../scripts/lib/ascii-corpus.ts'
import {
  emptyCounts,
  emptyRealCounts,
  measureRealBends,
  readGrid,
} from '../scripts/lib/ascii-topology.ts'
import { subgraphSources } from '../scripts/lib/flowchart-arb.ts'

// Classes in order: lost, hidden, stacked, crossings, faces, ports, shape, side, labels.
const score = (o: Partial<Record<(typeof CLASSES)[number], number>> = {}) =>
  CLASSES.map((c) => o[c] ?? 0)

const STACKED = CLASSES.indexOf('stacked')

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

  it('lets only an edge that was hidden whole pay for a new crossing', () => {
    expect(farther(score({ hidden: 1 }), score({ crossings: 2 }))).toBe(false)
    expect(farther(score({ crossings: 2 }), score({ hidden: 1 }))).toBe(true)
    // Two edges that stop sharing a stretch do not (`s445` under PR 3425), nor does regained text.
    expect(farther(score({ stacked: 7 }), score({ crossings: 1 }))).toBe(true)
    expect(farther(score({ lost: 1 }), score({ crossings: 1 }))).toBe(true)
    // One edge in view pays for any number of crossings.
    expect(farther(score({ hidden: 1 }), score({ crossings: 5 }))).toBe(false)
    // One edge shown and another hidden is no gain.
    expect(
      farther(score({ hidden: 1 }), score({ hidden: 1, crossings: 1 })),
    ).toBe(true)
    // Without a new crossing, unstacking is closer as before.
    expect(farther(score({ stacked: 2 }), score({ labels: 1 }))).toBe(false)
    expect(farther(score({ crossings: 2 }), score({ stacked: 1 }))).toBe(true)
  })

  it('leaves port order out of the verdict of a bare render, as a loss and as a gain', () => {
    const [ports, none] = [score({ ports: 1 }), score()]
    expect(farther(none, ports)).toBe(true)
    expect(farther(none, ports, true)).toBe(false)
    // With the provider a gain in port order pays for the shape; bare it does not.
    expect(farther(ports, score({ shape: 1 }))).toBe(false)
    expect(farther(ports, score({ shape: 1 }), true)).toBe(true)
    expect(farther(none, score({ faces: 1 }), true)).toBe(true)
  })

  it('reports a bare render that moved in port order alone, with no verdict', () => {
    const at = (s: number[]): Baseline => ({
      scores: { 's1:TD:bare': s, 's1:TD:prov': s, '8:1:TD:bare': s },
      drawings: {},
    })
    const v = compareScores(at(score()), at(score({ ports: 2 })))
    expect(v.farther).toEqual(['s1:TD:prov: ports 0->2'])
    expect(v.unjudged).toEqual([
      's1:TD:bare: ports 0->2',
      '8:1:TD:bare: ports 0->2',
    ])
    expect(v.closer).toEqual([])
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
        scores: {
          a: score(),
          b: score({ hidden: 1, stacked: 1 }),
          c: score({ faces: 1 }),
          d: score({ labels: 1 }),
          e: score(),
          gone: score(),
        },
        drawings: { a: 'x', e: 'same' },
      },
      {
        scores: {
          a: score({ ports: 1 }),
          b: score({ crossings: 1 }),
          c: score({ faces: 1 }),
          d: score(),
          e: score({ stacked: 1 }),
          added: score(),
        },
        drawings: { a: 'y', e: 'same' },
      },
    )
    // The picture is the same, so it cannot be farther (`s620` under PR 3425).
    expect(v.unseen).toEqual(['e'])
    expect(v.farther).toEqual(['a: ports 0->1'])
    // A hidden edge came into view, but with a crossing: listed apart.
    expect(v.traded).toEqual(['b: hidden 1->0, stacked 1->0, crossings 0->1'])
    expect(v.closer).toEqual(['d: labels 1->0'])
    expect(v.unmatched.sort()).toEqual(['added', 'gone'])
  })
})

describe('scoreOf', () => {
  it('turns counts into misses per class, crossings as the excess over mermaid', () => {
    const c = {
      ...emptyCounts(),
      ...emptyRealCounts(),
      lostText: 1,
      hidden: 4,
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
    expect(scoreOf(c)).toEqual([1, 4, 2, 3, 1, 2, 0, 1, 1])
    // Fewer crossings than mermaid is not a negative miss.
    expect(scoreOf({ ...c, crossings: 1 })[3]).toBe(0)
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

describe('subgraphSources and renders', () => {
  it('gives the same sources every time, each with a frame and its edges', () => {
    const a = subgraphSources(120)
    expect(subgraphSources(120)).toEqual(a)
    expect(subgraphSources(5)).toEqual(a.slice(0, 5))
    for (const s of a)
      expect(s).toMatch(/^flowchart TD\n {2}subgraph S\n {4}a\n/)
    const edges = a.flatMap((s) => s.match(/^ {2}\w+ -->.*$/gm) ?? [])
    expect(edges.some((e) => e.startsWith('  S -->'))).toBe(true)
    expect(edges.some((e) => e.endsWith(' S'))).toBe(true)
    expect(edges.some((e) => e.includes('<br/>'))).toBe(true)
    expect(edges.some((e) => /^ {2}(\w+) -->(\|.*\|)? \1$/.test(e))).toBe(false)
  })

  it('keeps the sources that first showed a real defect at their numbers', () => {
    // PR 3423 lost a label on 109 (LR), PR 3426 an arrowhead on 616 (TD, bare).
    const list = renders([], 0, 617)
    const of = (key: string) => list.find((e) => e.key === key)!
    const edges = (key: string) =>
      of(key)
        .source.split('\n')
        .filter((l) => /^ {2}\w+ -->/.test(l))
    expect(edges('s109:LR:prov')).toEqual([
      '  S -->|longer one0| E',
      '  D -->|longer one1| C',
      '  C -->|x2| D',
      '  S --> D',
    ])
    expect(edges('s616:TD:bare')).toEqual([
      '  S -->|x0| C',
      '  a -->|lab1| C',
      '  a --> C',
      '  S --> C',
    ])
  })

  it('draws each source with and without the provider, against one layout', () => {
    const list = renders([8], 1, 2)
    expect(list.map((e) => [e.key, e.layout, e.bare])).toEqual([
      ['8:0:TD', '8:0:TD', false],
      ['8:0:TD:bare', '8:0:TD', true],
      ['8:0:LR', '8:0:LR', false],
      ['8:0:LR:bare', '8:0:LR', true],
      ['s0:TD:prov', 's0:TD', false],
      ['s0:TD:bare', 's0:TD', true],
      ['s0:LR:prov', 's0:LR', false],
      ['s0:LR:bare', 's0:LR', true],
      ['s1:TD:prov', 's1:TD', false],
      ['s1:TD:bare', 's1:TD', true],
      ['s1:LR:prov', 's1:LR', false],
      ['s1:LR:bare', 's1:LR', true],
    ])
    expect(list[6]!.source).toMatch(/^flowchart LR\n/)
  })

  it('draws bare when asked, and by --no-hints otherwise', () => {
    const src = renders([], 0, 110).at(-1)!.source
    expect(readGrid(src, true).text).not.toBe(readGrid(src).text)
    expect(readGrid(src, false).text).toBe(readGrid(src).text)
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

// Each case scores the list several times: room for a loaded machine.
describe('runCorpus', { timeout: 60_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'corpus-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))
  const deps = {
    start: async () => ({ close: async () => {} }) as never,
    // A route for every edge and no nodes: what the drawing alone shows is scored.
    oracle: (async (_: unknown, source: string) => ({
      dir: 'TD',
      nodes: [],
      edges: parseMermaid(source).edges.map((e, i) => ({
        id: `L_${e.source}_${e.target}_${i}`,
        from: e.source,
        to: e.target,
        pts: [
          [0, 0],
          [0, 90],
        ],
      })),
    })) as never,
  }
  /** A corpus folder of its own: 4 flat and 3 subgraph sources, each in TD and LR. */
  const open = () => {
    const dir = mkdtempSync(join(root, 'case-'))
    const files = {
      layouts: join(dir, 'mermaid-layouts.json'),
      baseline: join(dir, 'baseline.json'),
    }
    const read = (f: keyof typeof files) => readFileSync(files[f], 'utf8')
    const flags = ['--seeds', '8-8', '--runs', '4', '--subgraphs', '3']
    const run = async (args: string[] = [], over: object = {}) => {
      const lines: string[] = []
      const shards: string[] = []
      const code = await runCorpus(
        [
          '--dir',
          dir,
          ...flags,
          ...(args.includes('--jobs') ? [] : ['--jobs', '1']),
          ...args,
        ],
        {
          ...deps,
          log: (l) => lines.push(l),
          worker: (a) => {
            shards.push(
              a[a.indexOf('--part') + 1]! + a[a.indexOf('--shard') + 1]!,
            )
            return runCorpus(a, { ...deps, log: () => {} })
          },
          ...over,
        },
      )
      return { code, lines, shards }
    }
    const change = <T>(f: keyof typeof files, by: (now: T) => void) => {
      const now = JSON.parse(read(f)) as T
      by(now)
      writeFileSync(files[f], JSON.stringify(now))
    }
    /** Edits the baseline's scores. Without fingerprints every render counts as redrawn. */
    const rescore = (by: (scores: Baseline['scores']) => void) => {
      const b = readBaseline(files.baseline)
      by(b.scores)
      writeBaseline(files.baseline, { scores: b.scores, drawings: {} })
    }
    return { files, read, run, change, rescore }
  }
  const made = async () => {
    const c = open()
    expect((await c.run(['--refresh-mermaid', '--update'])).code).toBe(0)
    return c
  }

  it('stops with 2 when the layouts or the baseline are missing', async () => {
    const c = open()
    const none = await c.run()
    expect(none.code).toBe(2)
    expect(none.lines.at(-1)).toContain('run with --refresh-mermaid first')
    const noBase = await c.run(['--refresh-mermaid'])
    expect(noBase.code).toBe(2)
    expect(noBase.lines[0]).toContain('mermaid layouts: 14 written')
    expect(noBase.lines.at(-1)).toContain('run with --update')
  })

  it('writes a baseline, then passes against it with no browser', async () => {
    const c = await made()
    const written = readBaseline(c.files.baseline)
    // One line per render, so a diff of the file names each one that changed.
    expect(c.read('baseline').split('\n')).toHaveLength(31)
    expect(c.read('layouts').split('\n')).toHaveLength(18)
    expect(Object.keys(written.scores)).toHaveLength(28)
    const prints = Object.values(written.drawings)
    expect(prints).toHaveLength(28)
    expect(prints.every((d) => /^[0-9a-f]{8}$/.test(d))).toBe(true)
    const again = await c.run([], {
      start: async () => {
        throw new Error('no browser is started')
      },
    })
    expect(again.code).toBe(0)
    expect(again.lines[0]).toMatch(
      /^28 renders scored\. .*lost \d+ in \d+; hidden \d+ in \d+; stacked /,
    )
  })

  it('fails as out of date, not as farther, when a render is only closer', async () => {
    const c = await made()
    // The baseline says this render had one more stacked run.
    c.rescore((s) => {
      s['8:0:TD']![STACKED]! += 1
    })
    const { code, lines } = await c.run()
    expect(code).toBe(3)
    expect(
      lines.some((l) => /^closer {2}8:0:TD: stacked \d+->\d+$/.test(l)),
    ).toBe(true)
    expect(lines.at(-2)).toContain(
      'closer 1, traded for a crossing 0, farther 0',
    )
    expect(lines.at(-1)).toContain('The baseline is out of date')
    expect(lines.at(-1)).toContain('pnpm run corpus:check --update')
    // Recorded, it passes, and going back to the worse score is now farther.
    await c.run(['--update'])
    expect((await c.run()).code).toBe(0)
  })

  it('fails with the render named when one is farther', async () => {
    const c = await made()
    // The baseline says this render had one stacked run fewer.
    c.rescore((s) => {
      s['8:2:TD']![STACKED]! -= 1
    })
    const { code, lines } = await c.run()
    expect(code).toBe(1)
    expect(
      lines.some((l) => /^FARTHER 8:2:TD: stacked -?\d+->\d+/.test(l)),
    ).toBe(true)
    expect(lines.at(-1)).toContain('1 render(s) are farther')
    expect(lines.at(-1)).toContain('corpus:check --show <key>')
    expect(lines.at(-1)).toContain('corpus:check --update, and commit')
  })

  it('stops with 2 when the cached layouts are of another mermaid', async () => {
    const c = await made()
    const { code, lines } = await c.run([], { mermaid: '0.0.0' })
    expect(code).toBe(2)
    expect(lines.at(-1)).toContain('the repository pins 0.0.0')
    expect(lines.at(-1)).toContain('--refresh-mermaid --update')
  })

  it('does not score a layout cached for another source', async () => {
    const c = await made()
    c.change<Record<string, { src: string }>>('layouts', (l) => {
      l['8:0:TD']!.src = 'another'
    })
    const { code, lines } = await c.run()
    expect(code).toBe(1)
    expect(lines).toContain(
      'NOT SCORED 8:0:TD: the cached mermaid layout is of another source (run --refresh-mermaid)',
    )
  })

  it('draws a named render with mermaid’s routes and its score, and rejects an unknown one', async () => {
    const c = await made()
    const { code, lines } = await c.run(['--show', '8:0:TD,s0:LR:bare'])
    expect(code).toBe(0)
    const out = lines.join('\n')
    expect(out).toContain('## 8:0:TD\n')
    expect(out).toContain('## s0:LR:bare (drawn without the layout provider)')
    expect(out).toContain('flowchart TD')
    expect(out).toContain('mermaid routes (px, y down):')
    expect(out).toMatch(/ {2}\S+ -> \S+: \(0,0\) \(0,90\)/)
    expect(out).toMatch(/misses now: {6}lost \d+, hidden/)
    expect(out).toMatch(/misses baseline: lost \d+/)
    const unknown = await c.run(['--show', 'nope'])
    expect(unknown.code).toBe(2)
    expect(unknown.lines.at(-1)).toBe('nope: no such render')
    // A render that cannot be scored is said so, and is not a pass.
    const good = c.read('layouts')
    c.change<Record<string, { src: string }>>('layouts', (l) => {
      l['8:0:TD']!.src = 'another'
    })
    const stale = await c.run(['--show', '8:0:TD'])
    expect(stale.code).toBe(1)
    expect(stale.lines.at(-1)).toContain('NOT SCORED 8:0:TD: ')
    // No cached layout at all: no routes to list, and the same refusal.
    c.change<Record<string, object>>('layouts', (l) => {
      delete l['8:0:TD']
    })
    const uncached = await c.run(['--show', '8:0:TD'])
    expect(uncached.code).toBe(1)
    expect(uncached.lines.at(-2)).toBe('mermaid routes (px, y down):')
    expect(uncached.lines.at(-1)).toContain('no cached mermaid layout')
    writeFileSync(c.files.layouts, good)
    // A flag given last, with no value, keeps its default.
    const bare = await c.run(['--show'])
    expect(bare.code).toBe(0)
    // Without a baseline there is nothing to compare with.
    rmSync(c.files.baseline)
    const alone = await c.run(['--show', '8:0:TD'])
    expect(alone.lines.at(-1)).toBe('misses baseline: none')
  })

  it('fails on a render the baseline does not have', async () => {
    const c = await made()
    c.rescore((s) => {
      delete s['8:0:TD']
    })
    const { code, lines } = await c.run()
    expect(code).toBe(1)
    expect(lines).toContain('UNMATCHED 8:0:TD')
  })

  it('fails on a render it cannot score, and then leaves the baseline as it was', async () => {
    const c = await made()
    const before = c.read('baseline')
    c.change<Record<string, { edges?: unknown[] }>>('layouts', (l) => {
      delete l['8:1:LR']
      l['8:2:TD'] = {}
      // A layout of another graph: it lacks the routes of this one.
      l['s0:TD']!.edges = []
    })
    const { code, lines } = await c.run()
    expect(code).toBe(1)
    expect(lines).toContain(
      'NOT SCORED 8:1:LR: no cached mermaid layout (run --refresh-mermaid)',
    )
    expect(lines.some((l) => l.startsWith('NOT SCORED 8:2:TD: '))).toBe(true)
    expect(
      lines.some((l) =>
        /^NOT SCORED s0:TD:prov: the cached mermaid layout lacks the route of \d/.test(
          l,
        ),
      ),
    ).toBe(true)
    const update = await c.run(['--update'])
    expect(update.code).toBe(1)
    expect(update.lines.at(-1)).toContain('baseline not written')
    expect(c.read('baseline')).toBe(before)
  })

  it('rejects a baseline of another score format', async () => {
    const c = await made()
    c.rescore((s) => {
      s['8:0:TD']!.pop()
    })
    const short = await c.run()
    expect(short.code).toBe(2)
    expect(short.lines.at(-1)).toContain('another score format')
    writeFileSync(c.files.baseline, '{}')
    expect((await c.run()).code).toBe(2)
  })

  it('writes the same files as one process, whatever the number of jobs', async () => {
    const one = await made()
    const three = open()
    const { code, lines, shards } = await three.run([
      '--jobs',
      '3',
      '--refresh-mermaid',
      '--update',
    ])
    expect(code).toBe(0)
    expect(shards).toEqual([
      'layouts0/3',
      'layouts1/3',
      'layouts2/3',
      'scores0/3',
      'scores1/3',
      'scores2/3',
    ])
    expect(lines[1]).toMatch(/^28 renders scored/)
    expect(three.read('layouts')).toBe(one.read('layouts'))
    expect(three.read('baseline')).toBe(one.read('baseline'))
  })

  it('reports what a worker could not score, and stops with 2 when one fails', async () => {
    const c = await made()
    c.change<Record<string, object>>('layouts', (l) => {
      delete l['s1:LR']
    })
    const missing = await c.run(['--jobs', '2'])
    expect(missing.code).toBe(1)
    expect(
      missing.lines.filter((x) => x.startsWith('NOT SCORED')).sort(),
    ).toEqual([
      'NOT SCORED s1:LR:bare: no cached mermaid layout (run --refresh-mermaid)',
      'NOT SCORED s1:LR:prov: no cached mermaid layout (run --refresh-mermaid)',
    ])
    const failed = await c.run(['--jobs', '2'], { worker: async () => 1 })
    expect(failed.code).toBe(2)
    expect(failed.lines).toEqual(['Error: a scores worker failed (exit 1, 1)'])
  })

  it('starts real workers that run the CLI itself', async () => {
    const c = await made()
    const cli = process.argv[1]!
    const exec = process.execArgv
    process.argv[1] = resolve('scripts/ascii-corpus.ts')
    process.execArgv = ['--import', 'tsx']
    try {
      const real = await c.run(['--jobs', '2'], { worker: undefined })
      expect(real.lines.at(-1)).toBe(
        'closer 0, traded for a crossing 0, farther 0, same drawing rescored 0, unmatched 0, not scored 0',
      )
      expect(real.code).toBe(0)
    } finally {
      process.argv[1] = cli
      process.execArgv = exec
    }
  })
})

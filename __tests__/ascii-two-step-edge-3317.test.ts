/**
 * #3317 (provider, horizontal flows): mermaid@12.3.0 takes
 * `n3 ---|JwKB0r2c| n0` down in two steps, `[974,133] [954,133] [954,163]
 * [764,163] [764,198] [744,198]` (RL): one beside each end, the label on the
 * long run at x 855, the centre of `v94mID6Z`, whose layer the run passes
 * (headless, `scripts/lib/real-mermaid.ts`).
 *
 * The provider gives the two steps and the layer (`AsciiEdgeHint.steps`,
 * `labelOver`). Without a provider there are none and nothing changes. SVG has
 * no analogue (its routes are ELK's own); its snapshot pins the pair.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import type { AsciiEdgeHint } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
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

type Steps = AsciiEdgeHint['steps']

/** The provider's hints with the steps of the edges named `from>to` replaced. */
const drawWithSteps = (
  src: string,
  replaced: Record<string, Steps>,
): string[] => {
  registerAsciiLayout({
    graph: (g) => {
      const h = asciiLayoutProvider.graph!(g)!
      return {
        ...h,
        edges: h.edges.map((e) => {
          const key = `${e.from}>${e.to}`
          if (!(key in replaced)) return e
          const { steps: _, ...rest } = e
          const steps = replaced[key]
          return steps ? { ...rest, steps } : rest
        }),
      }
    },
  })
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const seed = (dir: string): string => `flowchart ${dir}
  n0(["3yyrnb0d"])
  n1["xUlLMQ"]
  n2(["MHo"])
  n3("FvE0Z3vi")
  n4("QAV6h4ti")
  n5("v94mID6Z")
  n2 ---|0| n4
  n5 ==> n0
  n3 -->|63B4| n2
  n3 ---|JwKB0r2c| n0
  n0 -.->|y1RSQ58Y| n2
`

const TWO: Steps = [
  { at: 0.1, rows: 1 },
  { at: 0.9, rows: 1 },
]

/** Whether forcing two steps on `edge` draws anything its absence does not. */
const bends = (
  src: string,
  edge = 'n3>n0',
  others: Record<string, Steps> = {},
  steps: Steps = TWO,
): boolean =>
  drawWithSteps(src, { ...others, [edge]: steps }).join('\n') !==
  drawWithSteps(src, { ...others, [edge]: undefined }).join('\n')

describe('an edge mermaid steps down twice has a turn beside each end (#3317)', () => {
  it('RL with a provider: a step out of the source, the label centred over the spanned layer, a step into the target', () => {
    const out = draw(seed('RL'), true)
    expect(out.slice(11, 18)).toEqual([
      '│ QAV6h4ti ├──0──( MHo  )                                                       │ FvE0Z3vi │',
      '│          │     (      )◄┄┐                                                 ┌──┤          │',
      '╰──────────╯     ╰──────╯  ┆           ╭───────────╮ ┌───────────JwKB0r2c────┘  ╰──────────╯',
      '                           ┆           (           )─┘',
      '                           └┄┄y1RSQ58Y┄┄  3yyrnb0d )',
      '                                       (           )◄━━━━━┐',
      '                                       ╰───────────╯      ┃    ╭──────────╮',
    ])
    // The label's centre is the spanned node's.
    const centre = (text: string): number => {
      const line = out.find((l) => l.includes(text))!
      return line.indexOf(text) + Math.floor(text.length / 2)
    }
    expect(
      Math.abs(centre('JwKB0r2c') - centre('v94mID6Z')),
    ).toBeLessThanOrEqual(1)
  })

  it('LR is the mirror', () => {
    expect(draw(seed('LR'), true).slice(12, 15)).toEqual([
      '│          ├──┐                                                 ┌┄►(      )     │          │',
      '╰──────────╯  └────JwKB0r2c───────────┐ ╭───────────╮           ┆  ╰──────╯     ╰──────────╯',
      '                                      └─(           )           ┆',
    ])
  })

  it('without a provider the edge keeps its route', () => {
    expect(draw(seed('LR'), false).join('\n')).toMatchSnapshot()
  })

  it('SVG and ASCII snapshots', () => {
    expect(draw(seed('RL'), true).join('\n')).toMatchSnapshot()
    expect(renderMermaidSVG(seed('RL'))).toMatchSnapshot()
  })

  it.each([
    ['one step', [{ at: 0.5, rows: 2 }]],
    [
      'a first step away from the target',
      [
        { at: 0.1, rows: -1 },
        { at: 0.9, rows: 1 },
      ],
    ],
    [
      'a second step away from the target',
      [
        { at: 0.1, rows: 1 },
        { at: 0.9, rows: -1 },
      ],
    ],
  ])('no second turn for %s', (_, steps) => {
    expect(bends(seed('LR'), 'n3>n0', {}, steps)).toBe(false)
  })

  it('a step share past either end row still leaves a run between them', () => {
    const lopsided = (a: number, b: number): string =>
      drawWithSteps(seed('LR'), {
        'n3>n0': [
          { at: 0.1, rows: a },
          { at: 0.9, rows: b },
        ],
      }).join('\n')
    expect(lopsided(9, 1)).toBe(lopsided(1, 9))
  })

  it('a label wider than the spanned layer is still centred over it', () => {
    const out = draw(
      seed('LR').replace('JwKB0r2c', 'a much longer label'),
      true,
    )
    const centre = (text: string): number => {
      const line = out.find((l) => l.includes(text))!
      return line.indexOf(text) + Math.floor(text.length / 2)
    }
    expect(
      Math.abs(centre('a much longer label') - centre('v94mID6Z')),
    ).toBeLessThanOrEqual(1)
  })

  it.each([
    ['a decision source', seed('LR').replace('n3("FvE0Z3vi")', 'n3{"Fv"}')],
    ['a decision target', seed('LR').replace('n0(["3yyrnb0d"])', 'n0{"3yy"}')],
  ])('no second turn for %s', (_, src) => {
    expect(bends(src)).toBe(false)
  })

  it('no second turn for an edge against the flow', () => {
    // Out of the right face and into the left one would loop round both ends.
    const src = seed('LR').replace('n3 ---|JwKB0r2c| n0', 'n0 ---|JwKB0r2c| n3')
    expect(
      bends(src, 'n0>n3', {}, [
        { at: 0.1, rows: -1 },
        { at: 0.9, rows: -1 },
      ]),
    ).toBe(false)
  })

  describe('another edge into the target from beyond the run', () => {
    const framed = (exits: string): string =>
      'flowchart LR\n  subgraph S\n    a\n    b\n    a --> b\n  end\n' +
      `${exits}  a -->|x1| D\n  S -->|one3<br/>two3| E\n  S --> E\n`
    const up: Steps = [
      { at: 0.1, rows: -1 },
      { at: 0.75, rows: -1 },
    ]

    it('holds the edge to its route: their rises would cross its run', () => {
      // mermaid@12.3.0 turns `x1` up at x 474, before `lab0` does at 549; the
      // grid has one column for both rises.
      const src = framed('  S -->|lab0| D\n  S -->|x2| D\n')
      expect(bends(src, 'a>D', {}, up)).toBe(false)
    })

    it('with none, the edge turns beside each end', () => {
      expect(bends(framed(''), 'a>D', {}, up)).toBe(true)
    })
  })

  // `D` steps up twice to `B`; `D --- E` turns once, further along.
  const further = (end: string): string =>
    'flowchart LR\n  n0(["623LR6"])\n  n1["8gs0Ov"]\n  n2{"klE"}\n  n3(["D45"])\n' +
    '  n4(["Q"])\n  n5["nQ7HQS"]\n  n5 -.->|lEeFRa5| n1\n  n1 -.->|6i8q| n5\n' +
    `  n3 ---|7B29a8| n1\n  n0 ==>|242W2| n1\n  n2 --- n2\n  n4 ---|5Ce789| n4\n${end}  n2 --- n4\n`

  it('no second turn where an edge of the source climbs past it, further along', () => {
    // mermaid@12.3.0 runs `n3 --- n5` under `n1` and rises after it, with no
    // crossing; here the search takes it up through the run.
    const src = further('  n3 ---|3lX8JC0| n5\n')
    const up: Steps = [
      { at: 0.1, rows: -1 },
      { at: 0.9, rows: -6 },
    ]
    expect(bends(src, 'n3>n1', {}, up)).toBe(false)
    // Not one that climbs less, or that steps twice itself.
    const other = (steps: Steps): boolean =>
      bends(src, 'n3>n1', { 'n3>n5': steps }, up)
    expect(other([{ at: 0.9, rows: -1 }])).toBe(true)
    expect(
      other([
        { at: 0.1, rows: -8 },
        { at: 0.9, rows: 1 },
      ]),
    ).toBe(true)
  })

  it('an edge of the source to a nearer node does not hold it', () => {
    // `S1 --> S0` climbs past `e0`'s run, but ends before it does.
    const src =
      'stateDiagram-v2\n direction LR\n S0-->S1\n S0-->S2\n S1-->S3\n' +
      ' S1-->S4 : e0\n S1-->S0\n S4-->S0 : e1\n S4-->S0\n'
    expect(draw(src, true).find((l) => l.includes('e0'))).toMatch(/└─+e0─+┐/)
    // Even one hinted to climb higher than `e0`'s two steps.
    expect(bends(src, 'S1>S4', { 'S1>S0': [{ at: 0.9, rows: 9 }] })).toBe(true)
  })

  it('an edge of the source that passes below does not hold it', () => {
    // `IMI` turns once and goes further, but climbs less than `oA` does.
    const src =
      'flowchart LR\n  n0(["l5"])\n  n1(["Dop6cuzt"])\n  n2(["VwkAyWH"])\n' +
      '  n3(["e8g66z"])\n  n4("c7Mra4")\n  n5(["06vA"])\n  n1 -.->|DIS| n3\n' +
      '  n2 --- n1\n  n2 ==>|hX3| n2\n  n3 ==>|yf2PRDUy| n5\n  n2 -->|oA| n3\n' +
      '  n4 -->|V| n2\n  n2 ---|IMI| n5\n  n0 --> n1\n'
    expect(
      bends(src, 'n2>n3', {}, [
        { at: 0.1, rows: -1 },
        { at: 0.9, rows: -3 },
      ]),
    ).toBe(true)
  })

  it('an even label between two steps keeps a stroke cell off both corners', () => {
    const src =
      'flowchart LR\n  n0["1h"]\n  n1("i4T19yTJ")\n  n2("u")\n  n3["iC"]\n' +
      '  n4["o"]\n  n3 --- n2\n  n0 ---|K5L61veL| n2\n  n0 -->|nHNdZ| n4\n' +
      '  n2 -.->|5| n2\n'
    expect(draw(src, true).find((l) => l.includes('K5L61veL'))).toMatch(
      /└─+K5L61veL─+┐/,
    )
  })

  it('no second turn for one of two edges between the same nodes', () => {
    const src =
      'flowchart LR\n  n0["rl"]\n  n1(["97jDa"])\n  n2["Y5K"]\n  n3(["3"])\n' +
      '  n4(["j"])\n  n0 ==> n1\n  n0 -->|8JJI16| n4\n  n0 ==>|291c5| n4\n'
    expect(bends(src, 'n0>n4')).toBe(false)
  })

  it('no second turn for the exit of a frame', () => {
    // Its exits are planned with the frame (cluster-fans.ts).
    const src =
      'flowchart LR\n  subgraph S\n    a\n    b\n  end\n  S --> E\n' +
      '  S -->|longer one1| C\n  b -->|x2| D\n  E --> C\n'
    expect(
      bends(src, 'S>C', {}, [
        { at: 0.1, rows: -1 },
        { at: 0.9, rows: -1 },
      ]),
    ).toBe(false)
  })

  it('no second turn beside a frame that holds neither end', () => {
    // The run from `D` up to `C` would lie under `S`, `x` glued to the label
    // of the edge leaving it.
    const framed =
      'flowchart LR\n  subgraph S\n    a --> b\n  end\n  S -->|x0| C\n' +
      '  D -->|x1| E\n  D -->|x2| C\n  S -->|longer one3| E\n'
    expect(draw(framed, true).join('\n')).not.toContain('longer one3x2')
    expect(bends(framed, 'D>C')).toBe(false)
  })

  it('another line style turning once beside the source holds the edge to its route', () => {
    const src = seed('LR').replace('n3 -->|63B4|', 'n3 -.->|63B4|')
    const turn = (rows: number, at: number): Record<string, Steps> => ({
      'n3>n2': [{ at, rows }],
    })
    expect(bends(src, 'n3>n0', turn(1, 0.1))).toBe(false)
    // The other way, or beside the other end, it is in no one's column.
    expect(bends(src, 'n3>n0', turn(-1, 0.1))).toBe(true)
    expect(bends(src, 'n3>n0', turn(1, 0.9))).toBe(true)
  })

  it('so does one turning once beside the target', () => {
    const turn: Record<string, Steps> = { 'n5>n0': [{ at: 0.9, rows: 1 }] }
    expect(bends(seed('LR'), 'n3>n0', turn)).toBe(false)
  })
})

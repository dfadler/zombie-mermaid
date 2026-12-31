/**
 * #2886: the siblings leaving a cluster for one target, left to right.
 *
 * mermaid@12.3.0 (`scripts/lib/real-mermaid.ts`) routes the outer siblings round
 * the target: the first ones rise beside the cluster, run over the target and
 * drop beside it, the last ones dip under it the same way, and the middle one
 * stays straight. The drop is the longer leg (strict bends vs real: Five 0.90,
 * 0.80, 0.70, 0.80, 0.90; the grid draws 0.86, 0.77 and 0.80s). The routes nest
 * and never cross.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { samples } from '../samples/samples-data.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'
import { readGrid } from '../scripts/lib/ascii-topology.ts'
import { splitSiblings } from '../packages/ascii-renderer/src/cluster-fans.ts'

const source = (name: string, dir: 'LR' | 'RL'): string =>
  samples
    .find((s) => s.title.includes(name))!
    .source.replace('flowchart TD', `flowchart ${dir}`)

const withHints = <T>(run: () => T): T => {
  registerAsciiLayout(asciiLayoutProvider)
  try {
    return run()
  } finally {
    registerAsciiLayout(undefined)
  }
}

const draw = (src: string): string =>
  withHints(() => renderMermaidASCII(src, { colorMode: 'none' }))

const CASES = [
  // [sample, siblings, over, under]
  ['Five Cluster Exit', 5, 2, 2],
  ['Six Cluster Exit', 6, 3, 3],
  ['Nine Cluster Exit', 9, 4, 4],
  ['No Other Exit', 3, 1, 1],
] as const

describe('cluster exit siblings go round the target (#2886)', () => {
  for (const dir of ['LR', 'RL'] as const) {
    const head = dir === 'LR' ? '►' : '◄'
    for (const [name, n, over, under] of CASES) {
      const src = source(name, dir)

      it(`${name} ${dir}: ${n} arrowheads into T, the first ${over} over it and the last ${under} under it`, () => {
        const lines = draw(src).split('\n')
        // One arrowhead per sibling into T, one into S and, where there is a U, one for it.
        const heads = n + 1 + (name.includes('No Other') ? 0 : 1)
        expect(lines.join('').split(head).length - 1).toBe(heads)
        const middle = lines.findIndex((l) => /│ T +│/.test(l))
        const at = lines[middle]!.indexOf('T') - 2
        const top = lines.findLastIndex((l, i) => i < middle && l[at] === '┌')
        const bottom = lines.findIndex((l, i) => i > middle && l[at] === '└')
        const rowOf = (label: string): number =>
          lines.findIndex((l) => l.includes(`─${label}─`))
        // The first sibling's run is above T's top border, the last one's below its bottom.
        expect(rowOf('1')).toBeLessThan(top)
        expect(rowOf(String(n))).toBeGreaterThan(bottom)
      })

      it(`${name} ${dir}: the outer siblings drop beside T, as mermaid draws them`, () => {
        const edges = withHints(() => readGrid(src).edges).filter(
          (e) => e.from === 'S' && e.to === 'T',
        )
        expect(edges).toHaveLength(n)
        const bends = edges.map((e) => e.bend)
        // The outer siblings' longest leg is the drop beside T (real: 0.90 down to 0.64).
        for (const b of [
          ...bends.slice(0, over),
          ...bends.slice(-Math.min(under, 2)),
        ]) {
          expect(b).toBeGreaterThanOrEqual(0.55)
        }
        // Nested, so the outermost is farthest out: the first and last bend nearest T.
        expect(bends[0]!).toBeGreaterThanOrEqual(bends[over - 1]!)
      })

      it(`${name} ${dir}: every stroke starts on the cluster's wall, none crosses it (#3278)`, () => {
        const lines = draw(src).split('\n')
        // A stroke through the wall would draw a cross; one leaving the member would break its border.
        expect(lines.some((l) => l.includes('┼'))).toBe(false)
        expect(lines.some((l) => /│ a │/.test(l))).toBe(true)
      })

      it(`${name} ${dir}: the middle sibling bumps only where real draws a bump`, () => {
        const edges = withHints(() => readGrid(src).edges).filter(
          (e) => e.from === 'S' && e.to === 'T',
        )
        // Six: real's #4 is a 17px bump, first run at 0.37; a drop beside T reads 0.55 or more.
        // Five: the middle one is a 6px jog at 0.70, drawn as a one-row step beside the target.
        // Nine (2 and 3px) and No Other Exit (straight): nothing a grid can show.
        const early = edges.flatMap((e, i) =>
          e.bend !== undefined && e.bend < 0.5 ? [i] : [],
        )
        expect(early).toEqual(name.startsWith('Six') ? [3] : [])
      })

      it(`${name} ${dir}: snapshots SVG and ASCII`, () => {
        expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
        expect(draw(src)).toMatchSnapshot('ascii-hints')
      })
    }
  }

  // Variants the samples do not cover: an unlabelled middle edge, wide labels, a second
  // target dropping beside the cluster before or after the fan, another node in the
  // gutter, and a graph whose fan would cross a node. Every label and arrowhead must stay.
  const VARIANTS: Record<string, string> = {
    'wide labels with a node in the gutter': `flowchart LR
  subgraph S [Cluster]
    a
  end
  Start --> S
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S -->|other| U
  X --> T`,
    'another exit before the fan': `flowchart LR
  subgraph S [Cluster]
    a
  end
  S -->|early| U
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|4| T
  U --> V`,
    'a node on the cluster row': `flowchart LR
  subgraph S [Cluster]
    a
  end
  a2[Wall] --> S
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|4| T
  S -->|5| T
  Q --> T
  Q --> a2`,
    'two siblings': `flowchart LR
  subgraph S [Cluster]
    a
  end
  S -->|1| T
  S -->|2| T`,
  }
  for (const [name, src] of Object.entries(VARIANTS)) {
    for (const dir of ['LR', 'RL'] as const) {
      it(`${name} (${dir}) keeps every label and arrowhead`, () => {
        const text = src.replace('flowchart LR', `flowchart ${dir}`)
        const out = draw(text)
        const labels = [...text.matchAll(/\|([^|]+)\|/g)].map((m) => m[1]!)
        for (const l of labels) expect(out).toContain(l)
        const edges = text.split('-->').length - 1
        const heads = out.split(dir === 'LR' ? '►' : '◄').length - 1
        expect(heads).toBeGreaterThanOrEqual(edges - 1)
      })
    }
  }

  it('an exit to another column rises in the fan target’s rise column', () => {
    // U lies beyond T, so its own target column is not T's: the exit must still share T's rise column.
    const src = `flowchart LR
  subgraph S [Cluster]
    a
  end
  S -->|early| U
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S -->|4| T
  T --> V
  V --> U`
    const lines = draw(src).split('\n')
    const early = lines.find((l) => l.includes('early'))!
    // The first sibling leaves the wall and rises in the fan's rise column.
    const rise = lines.find((l) => l.includes('├─┘'))!.lastIndexOf('┘')
    expect(rise).toBeGreaterThan(0)
    expect(early.indexOf('┌')).toBe(rise)
  })

  describe('splitSiblings', () => {
    const T = true
    const F = false
    it('splits siblings that all go round into a leading half over and the rest under', () => {
      expect(splitSiblings([T, T, T, T])).toEqual({ over: 2, under: 2 })
      expect(splitSiblings([T, T, T])).toEqual({ over: 2, under: 1 })
    })
    it('keeps the straight ones in the middle, the leading round ones over and the trailing ones under', () => {
      expect(splitSiblings([T, T, F, T, T])).toEqual({ over: 2, under: 2 })
      expect(splitSiblings([T, F, F, T])).toEqual({ over: 1, under: 1 })
    })
    it('allows a fan with only an over side or only an under side', () => {
      expect(splitSiblings([T, T, F])).toEqual({ over: 2, under: 0 })
      expect(splitSiblings([F, T, T])).toEqual({ over: 0, under: 2 })
    })
    it('refuses a round sibling between straight ones, which would cross them', () => {
      expect(splitSiblings([T, F, T, F, T])).toBeNull()
    })
    it('refuses fewer than two round siblings', () => {
      expect(splitSiblings([F, F, F])).toBeNull()
      expect(splitSiblings([T, F, F])).toBeNull()
      expect(splitSiblings([F, F, T])).toBeNull()
    })
  })

  // Real inputs that reach each way a fan is refused or shaped, found by fuzzing the
  // shapes around a cluster with edges to one target.
  const HEAD = `flowchart LR
  subgraph S [Cluster]
    a
  end
`
  const sibs = (n: number): string =>
    Array.from({ length: n }, (_, i) => `  S -->|${i + 1}| T`).join('\n')
  const SHAPES: Record<
    string,
    { src: string; labels: number; heads?: number }
  > = {
    'a target behind the cluster': {
      src: `${HEAD}  Start --> T\n  T --> S\n${sibs(4)}`,
      labels: 4,
    },
    'a round sibling between straight ones': {
      src: `${HEAD}  S --> U\n  S --> U\n${sibs(3)}`,
      labels: 3,
      heads: 5,
    },
    'only siblings going over the target': {
      src: `${HEAD}  T --> a\n${sibs(5)}`,
      labels: 5,
      heads: 6,
    },
    'only siblings going under the target': {
      src: `${HEAD}  S --> Y\n  S -->|1| T\n  S -->|2| T\n  S -->|3| T\n  S --> V\n  S -->|4| T\n  S -->|5| T\n  S --> U\n  S -->|6| T`,
      labels: 6,
      heads: 9,
    },
    'a fan whose route another node blocks': {
      src: `${HEAD}  S --> U\n  U --> V\n  V --> T\n${sibs(3)}`,
      labels: 3,
      heads: 6,
    },
  }
  for (const [name, c] of Object.entries(SHAPES)) {
    it(`${name} keeps every label (and an arrowhead per edge where each has its own)`, () => {
      const out = draw(c.src)
      for (let i = 1; i <= c.labels; i++) expect(out).toContain(String(i))
      if (c.heads !== undefined)
        expect([...out].filter((ch) => '►◄▲▼'.includes(ch)).length).toBe(
          c.heads,
        )
    })
  }

  it('a target behind the cluster takes no fan: nothing runs through its box', () => {
    const out = draw(SHAPES['a target behind the cluster']!.src)
    // The Start -> T stroke stays a plain arrow across the gap; a fan planned there
    // would draw its runs through T and the cluster.
    expect(out.split('\n').find((l) => l.includes('Start'))).not.toContain('┼')
  })

  it('siblings only going over the target all run above its top border', () => {
    const lines = draw(
      SHAPES['only siblings going over the target']!.src,
    ).split('\n')
    const top = lines.findIndex(
      (l) => /┌─+┐\s*$/.test(l) && !l.includes('Cluster') && !l.startsWith('┌'),
    )
    for (const label of ['1', '2', '3']) {
      expect(lines.findIndex((l) => l.includes(`─${label}─`))).toBeLessThan(top)
    }
  })

  it('siblings only going under the target reach it from below', () => {
    const lines = draw(
      SHAPES['only siblings going under the target']!.src,
    ).split('\n')
    const t = lines.findIndex((l) => /│ T │/.test(l))
    const rows = ['4', '5', '6'].map((d) =>
      lines.findIndex((l) => l.includes(d)),
    )
    for (const r of rows) expect(r).toBeGreaterThan(t)
  })
  // #3310: a stroke out of a cluster starts on the cluster's wall in real and in the hint, not on
  // the stand-in node's face inside it; read from the face, a bend a quarter of the way along
  // the gap measured as the middle.
  for (const dir of ['LR', 'RL'] as const) {
    it(`an unlabelled exit to a node beside the fan bends where the hint says, ${dir}`, () => {
      const src = `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S --> U`
      const u = withHints(() => readGrid(src).edges).find((e) => e.to === 'U')!
      // Real mermaid@12.3.0 and the ELK hint: 0.25 (scripts/lib/oracle-layout.ts).
      expect(u.bend).toBeCloseTo(0.25, 1)
    })

    // #3310 case 1: `T` on the stand-in's row, the rises beside the cluster (ascii-cluster-fan-target-row-3310).
    it(`an unlabelled exit to a node beside the fan, ${dir}: snapshots SVG and ASCII, with and without a provider (#3310)`, () => {
      const src = `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S --> U`
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(draw(src)).toMatchSnapshot('ascii-hints')
      expect(renderMermaidASCII(src, { colorMode: 'none' })).toMatchSnapshot(
        'ascii-bare',
      )
    })
  }
  // #3374: a top-to-bottom fan with wide labels steps each stroke out to its label
  // (ascii-cluster-fan-wide-labels-3374).
  for (const dir of ['TD', 'BT'] as const) {
    it(`a top-to-bottom fan with wide labels, ${dir}: snapshots SVG and ASCII, with and without a provider (#3374)`, () => {
      const src = `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S -->|other| U`
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(draw(src)).toMatchSnapshot('ascii-hints')
      expect(renderMermaidASCII(src, { colorMode: 'none' })).toMatchSnapshot(
        'ascii-bare',
      )
    })
  }
  // #3247: two clusters fanning into one target between them, drawn as nested Zs
  // (ascii-cluster-fan-two-clusters-3247).
  for (const dir of ['LR', 'RL'] as const) {
    it(`two clusters into one target, ${dir}: snapshots SVG and ASCII, with and without a provider (#3247)`, () => {
      const src = `flowchart ${dir}
  subgraph S1 [One]
    a
  end
  subgraph S2 [Two]
    b
  end
  S1 -->|p| T
  S1 -->|q| T
  S1 -->|r| T
  S2 -->|x| T
  S2 -->|y| T
  S2 -->|z| T`
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(draw(src)).toMatchSnapshot('ascii-hints')
      expect(renderMermaidASCII(src, { colorMode: 'none' })).toMatchSnapshot(
        'ascii-bare',
      )
    })
  }
  // #3373: another exit to a node a layer past the fan's target has its own port
  // (ascii-cluster-fan-far-exit-3373).
  for (const dir of ['TD', 'BT'] as const) {
    it(`an exit to a node a layer past the target, ${dir}: snapshots SVG and ASCII, with and without a provider (#3373)`, () => {
      const src = `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|1| T
  S -->|2| T
  S -->|3| T
  S --> U
  T --> U`
      expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
      expect(draw(src)).toMatchSnapshot('ascii-hints')
      expect(renderMermaidASCII(src, { colorMode: 'none' })).toMatchSnapshot(
        'ascii-bare',
      )
    })
  }
  // #3372: the target centred on its entries past two columns, on a bundle, in a
  // frame, and with the node below it (ascii-cluster-fan-target-offset-3372).
  const head = '  subgraph S [Cluster]\n    a\n  end\n'
  const one = (n: number): string =>
    Array.from({ length: n }, (_, i) => `  S -->|${i + 1}| T`).join('\n')
  for (const dir of ['TD', 'BT'] as const) {
    for (const [name, body] of [
      [
        'seven siblings and two other exits',
        `${one(7)}\n  S -->|o1| U\n  S -->|o2| V`,
      ],
      [
        'a bundled target',
        `  Start --> S\n${one(5)}\n  S -->|other| U\n  T --> V\n  T --> W`,
      ],
      [
        'a framed target',
        `  subgraph X [Box]\n    T\n  end\n  Start --> S\n${one(5)}\n  S -->|other| U`,
      ],
      [
        'a node below the target',
        `  Start --> S\n${one(5)}\n  S -->|other| U\n  T --> V`,
      ],
      [
        'a framed node below the target',
        `  Start --> S\n${one(5)}\n  S -->|other| U\n  subgraph Y [Below]\n    V\n  end\n  T --> V`,
      ],
      [
        'a stroke beside the target',
        `  Start --> S\n${one(7)}\n  S -->|o1| U\n  S -->|o2| V\n  T --> Start`,
      ],
    ] as const) {
      it(`a fan's target, ${name}, ${dir}: snapshots SVG and ASCII, with and without a provider (#3372)`, () => {
        const src = `flowchart ${dir}\n${head}${body}`
        expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
        expect(draw(src)).toMatchSnapshot('ascii-hints')
        expect(renderMermaidASCII(src, { colorMode: 'none' })).toMatchSnapshot(
          'ascii-bare',
        )
      })
    }
  }
  // #3310 case 2 (#3238's numbers): two siblings between the round ones, the unlabelled third
  // (real jogs of 7 and 5 px, no hint) and the fourth (a 26 px dip, real bend 0.24). The fourth
  // is drawn as a bump round the target like a lone middle one; the third has no bend hint, and
  // its `steps` draw it with a one-row step beside the cluster (real's larger one, at 0.32).
  for (const dir of ['LR', 'RL'] as const) {
    const two = `flowchart ${dir}
  subgraph S [Cluster]
    a
  end
  S -->|first label| T
  S -->|second| T
  S --> T
  S -->|fourth| T
  S -->|fifth one| T
  S -->|other| U`
    it(`two middle siblings, a stair and a bump, ${dir}: snapshots SVG and ASCII (#3310)`, () => {
      expect(renderMermaidSVG(two)).toMatchSnapshot('svg')
      expect(draw(two)).toMatchSnapshot('ascii-hints')
    })

    it(`the fourth of two middle siblings is drawn as a bump, ${dir}`, () => {
      const edges = withHints(() => readGrid(two).edges).filter(
        (e) => e.from === 'S' && e.to === 'T',
      )
      // Real: 0.24 (first run before the middle of the gap).
      expect(edges[3]!.runs![0]!.at).toBeLessThan(0.5)
      expect(edges[3]!.runs).toHaveLength(2)
      // The third is a stair of two steps (#3310): one before the middle, one after.
      expect(edges[2]!.runs).toHaveLength(2)
      expect(edges[2]!.runs![0]!.at).toBeLessThan(0.5)
      const text = draw(two)
      for (const label of [
        'first label',
        'second',
        'fourth',
        'fifth one',
        'other',
      ])
        expect(text).toContain(label)
      expect(text.match(/[►◄]/g)).toHaveLength(6)
    })

    it(`the same graph without a layout provider keeps every arrowhead on its own cell, ${dir}`, () => {
      const edges = readGrid(two).edges.filter((e) => e.to === 'T')
      expect(new Set(edges.map((e) => e.endCell)).size).toBe(edges.length)
    })
  }
  // #3310: in TD and BT the stroke leaves the cluster's bottom wall as well, and the bend is
  // measured from there. Six's fourth sibling steps on the first row past the labels, 0.58 of
  // the way from the wall to the target, where real's is 0.67 (#3233; it was 0.47 as a staircase).
  // #3233: the top-to-bottom fans, one-column steps on shared rows (ascii-cluster-fan-stairs-3233).
  for (const dir of ['TD', 'BT'] as const) {
    for (const [name] of CASES) {
      it(`${name} ${dir}: snapshots SVG and ASCII`, () => {
        const src = samples
          .find((s) => s.title.includes(name))!
          .source.replace('flowchart TD', `flowchart ${dir}`)
        expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
        expect(draw(src)).toMatchSnapshot('ascii-hints')
      })
    }
  }
  for (const dir of ['TD', 'BT'] as const) {
    it(`a TD/BT cluster exit is measured from the cluster wall, ${dir}`, () => {
      const src = samples
        .find((s) => s.title.includes('Six Cluster Exit'))!
        .source.replace('flowchart TD', `flowchart ${dir}`)
      const edges = withHints(() => readGrid(src).edges).filter(
        (e) => e.from === 'S' && e.to === 'T',
      )
      expect(edges[3]!.bend).toBeCloseTo(0.58, 1)
      // Pins the side: toBeCloseTo alone would also accept 0.49.
      expect(edges[3]!.bend).toBeGreaterThan(0.5)
    })
  }
})

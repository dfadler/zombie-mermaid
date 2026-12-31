/**
 * #3365: in a horizontal flow a self-loop's label touched a corner of its
 * loop. Since #3364 the loop is a hook over the node's top face with or
 * without a layout provider, and the label was written on the hook's run
 * (`┌VES┐`), touching both corners; a label longer than the run replaced the
 * corners and the run itself.
 *
 * mermaid@12.3.0 (`scripts/lib/real-mermaid.ts`), `flowchart LR`,
 * `n0 ---|VES| n0`: hook `[67,60] [67,40] [109,40] [109,60]`, label centred at
 * (84, 20): above the run, centred on it (the run's centre is x 88), clear of
 * the stroke. RL the same. `a much longer label`: the same hook, label centred
 * at (84, 20).
 *
 * The label of a lone top hook is now drawn on the row above the run, centred
 * on it. Where another edge's stroke or label holds that row the label takes
 * the next free row up, so it has a row of its own; where a stroke comes down
 * between the hook's legs and crosses every such row, the label moves along
 * the first row to the nearest clear cells. A multi-line label keeps the placement it had. SVG has no analogue:
 * its label positions are ELK's own.
 * Not checked on GitHub / mermaid.live.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const draw = (src: string, hints = false): string[] => {
  registerAsciiLayout(hints ? asciiLayoutProvider : undefined)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const loop = (dir: string, label = 'VES'): string =>
  `flowchart ${dir}\n  n0["a"]\n  n0 ---|${label}| n0\n`
const MODES: [string, boolean][] = [
  ['bare', false],
  ['provider', true],
]

describe('a top hook’s label sits over its run (#3365)', () => {
  describe.each(MODES)('%s', (_m, hints) => {
    it.each(['LR', 'RL'])(
      '%s: `VES` above the run, both corners drawn',
      (dir) => {
        expect(draw(loop(dir), hints)).toEqual([
          '  VES',
          ' ┌───┐',
          ' │   │',
          '┌┴───┴┐',
          '│     │',
          '│  a  │',
          '│     │',
          '└─────┘',
        ])
      },
    )

    it('a label longer than the run is centred over it and leaves it whole', () => {
      expect(
        draw(loop('LR', 'a much longer label'), hints).slice(0, 4),
      ).toEqual([
        '  a much longer label',
        '         ┌───┐',
        '         │   │',
        '┌────────┴───┴────────┐',
      ])
    })

    it.each(['x', 'ab', 'abcd'])(
      'label `%s` is centred on the run',
      (label) => {
        const rows = draw(loop('LR', label), hints)
        const run = rows[1]!
        const mid = (run.indexOf('┌') + run.indexOf('┐')) / 2
        const at = rows[0]!.indexOf(label)
        expect(at).toBeGreaterThanOrEqual(0)
        expect(Math.abs(at + (label.length - 1) / 2 - mid)).toBeLessThanOrEqual(
          0.5,
        )
        expect(run.trim()).toMatch(/^┌─+┐$/)
      },
    )

    it('beside another node: each loop’s label over its own hook', () => {
      expect(
        draw(
          'flowchart LR\n  n0["a"]\n  n1["b"]\n  n0 --> n1\n  n1 ---|VES| n1\n  n0 ---|x| n0\n',
          hints,
        ).slice(0, 4),
      ).toEqual([
        '  x         VES',
        ' ┌─┐       ┌───┐',
        ' │ │       │   │',
        '┌┴─┴┐     ┌┴───┴┐',
      ])
    })

    it('a multi-line label keeps its place on the hook', () => {
      const rows = draw(
        'flowchart LR\n  n0["a"]\n  n0 ---|"one<br/>two"| n0\n',
        hints,
      )
      expect(rows.slice(1, 4)).toEqual(['   ┌one┐', '   │two│', '┌──┴───┴──┐'])
    })

    it('a vertical flow’s left hook is not touched', () => {
      expect(draw(loop('TD'), hints)[2]).toBe('VES │  │ a │')
    })
  })

  const BUSY =
    'flowchart LR\n  n0{"uuaddmL"}\n  n1(["nZFCE4k"])\n  n3["SQ908Vk6"]\n  n4["cj7"]\n  n0 -.->|3i7l| n0\n  n0 --- n4\n  n1 -.->|kx7| n4\n  n4 ---|E1d07u9| n3\n  n1 ---|Aug4R71e| n3\n'

  it.each(['LR', 'RL'])(
    '%s, provider: with another edge’s stroke in the row over the run, the label takes the row above it',
    (dir) => {
      const rows = draw(BUSY.replace('LR', dir), true)
      const label = rows.findIndex((r) => r.includes('3i7l'))
      const stroke = rows.findIndex((r) => r.includes('kx7'))
      const run = rows.findIndex((r) => /┌┐/.test(r))
      expect(label).toBe(stroke - 1)
      expect(run).toBe(stroke + 1)
      // The other edge's stroke is whole and the label touches nothing.
      expect(rows[stroke]).toMatch(/┄{6,}kx7┄{6,}/)
      expect(rows[label]).toMatch(/(^| )3i7l( |$)/)
      const at = rows[label]!.indexOf('3i7l')
      expect(
        Math.abs(at + 1.5 - (rows[run]!.indexOf('┌┐') + 0.5)),
      ).toBeLessThanOrEqual(1)
    },
  )

  const CROSSED =
    'flowchart LR\n  n0{"88O"}\n  n1["jnQ"]\n  n2("4RfDC1dB")\n  n0 ---|4N0mRO2T| n1\n  n1 ---|C9EhTh| n1\n  n2 ---|nv206| n0\n  n1 -->|c2A2Ol| n0\n  n2 -.->|47xFg3zJ| n2\n  n0 -.->|WO4L| n2\n  n1 -.->|uMnm| n0\n  n0 ==>|TrEvCoh6| n2\n'

  it('provider: a stroke coming down between the legs crosses every row over the run, so the label moves along the first row, clear of it', () => {
    const rows = draw(CROSSED, true)
    const label = rows.findIndex((r) => r.includes('47xFg3zJ'))
    // Directly over the hook's run, one blank cell from the other edge's stroke.
    expect(rows[label]).toMatch(/ 47xFg3zJ ┆/)
    expect(rows[label + 1]).toMatch(/┌┄+┐/)
    // The other edge's stroke and label are whole.
    expect(rows.some((r) => r.includes('WO4L'))).toBe(true)
    expect(rows[label - 1]).toMatch(/┆ *$/)
  })

  it('provider: two un-nested loops on one node, each label on a row of its own over its hook', () => {
    const rows = draw(
      'flowchart LR\n  n0{"9c64E98n"}\n  n1{"x0X7"}\n  n1 ==>|2VfB53m8| n1\n  n0 ---|YSMh18r| n0\n  n1 ---|9xD| n1\n  n1 -.->|2uZs| n0\n  n1 ==>|wb| n0\n  n0 -->|5K| n0\n  n1 --> n1\n  n1 ==>|v6k| n0\n',
      true,
    )
    const outer = rows.findIndex((r) => r.includes('5K'))
    const inner = rows.findIndex((r) => r.includes('YSMh18r'))
    expect(inner).toBe(outer + 1)
    expect(rows[outer]!.trim()).toBe('5K')
    expect(rows[inner + 1]).toMatch(/┌┐/)
  })

  const FIRST_ROW =
    'flowchart LR\n  n0{"kY"}\n  n1["1Nqn3M2x"]\n  n2("0hE0")\n  n2 -.->|IC6EO3S4| n2\n  n1 ---|O4P0v| n1\n  n0 -->|MG649| n1\n  n0 ---|nxKekh2| n1\n  n0 -->|9n0753| n2\n  n2 -->|9kw4BL| n0\n  n0 -->|pIx2q69F| n1\n'

  it.each(MODES)(
    '%s: two hooks in a busy diagram, each label on the row over its own run',
    (_m, hints) => {
      const rows = draw(FIRST_ROW, hints)
      for (const label of ['O4P0v', 'IC6EO3S4']) {
        const y = rows.findIndex((r) => r.includes(label))
        const x = rows[y]!.indexOf(label)
        expect(rows[y + 1]!.slice(x - 2, x + label.length + 2)).toMatch(
          /[┌╭][─┄]+[┐╮]/,
        )
        expect(
          rows[y]!.slice(Math.max(0, x - 1), x + label.length + 1).trim(),
        ).toBe(label)
      }
    },
  )

  it.each([
    ['busy LR', BUSY],
    ['crossed LR', CROSSED],
    ['LR', loop('LR')],
    ['RL', loop('RL')],
    ['LR long label', loop('LR', 'a much longer label')],
  ])('%s: snapshots SVG and ASCII (grid and ELK hints)', (_n, src) => {
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
    expect(draw(src, false).join('\n')).toMatchSnapshot('ascii-grid')
    expect(draw(src, true).join('\n')).toMatchSnapshot('ascii-hints')
  })
})

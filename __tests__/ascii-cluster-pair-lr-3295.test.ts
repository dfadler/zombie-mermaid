/**
 * #3295, horizontal flows: a cluster's exit and the edge back from its target
 * (`S --> C` + `C --> S`). mermaid@12.3.0 (headless) draws both between the
 * frame's flow-side wall and `C`'s facing side, each ending on a border, the
 * edge declared first the upper one: `S --> C` `[212,56] [232,56] [232,69]
 * [252,69]` and `C --> S` `[252,78] [232,78] [232,91] [212,91]`, with the
 * frame at x 8 to 208 and `C` at x 248 to 400; declared the other way round
 * `C --> S` is `[252,69] … [212,56]` and `S --> C` `[212,91] … [252,78]`.
 * Before, the edge routed second went under the row and round the frame.
 * Without and with a layout provider; SVG snapshots pin the pair of renderers.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (src: string, hints: boolean): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none' })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const pair = (dir: string, first: string, second: string): string =>
  `flowchart ${dir}\n  subgraph S\n    a\n  end\n  ${first}\n  ${second}\n`

const CASES: Record<string, [string, string]> = {
  'exit first': ['S --> C', 'C --> S'],
  'edge back first': ['C --> S', 'S --> C'],
  'labelled, exit first': ['S -->|one<br/>two| C', 'C -->|back<br/>edge| S'],
  'labelled, edge back first': [
    'C -->|back<br/>edge| S',
    'S -->|one<br/>two| C',
  ],
  'one-character labels': ['S -->|x| C', 'C -->|y| S'],
  'a label on the edge back only': ['S --> C', 'C -->|a longer label| S'],
}

/** The rows of `a`'s box: border, three face rows, border. */
const rows = (lines: string[]): string[] => {
  const top = lines.findIndex(
    (l) => l.includes('┌───┐ │') || l.includes('│ ┌───┐'),
  )
  return lines.slice(top, top + 5)
}

describe('a cluster exit and the edge back run between the facing sides in a horizontal flow (#3295)', () => {
  for (const hints of [false, true]) {
    const mode = hints ? 'with' : 'without'

    it(`LR, exit first ${mode} a layout provider`, () => {
      expect(rows(render(pair('LR', ...CASES['exit first']!), hints))).toEqual([
        '│ ┌───┐ │   ┌───┐',
        '│ │   │ ├──►│   │',
        '│ │ a │ │   │ C │',
        '│ │   │ │◄──┤   │',
        '│ └───┘ │   └───┘',
      ])
    })

    it(`RL, exit first ${mode} a layout provider`, () => {
      expect(rows(render(pair('RL', ...CASES['exit first']!), hints))).toEqual([
        '┌───┐   │ ┌───┐ │',
        '│   │◄──┤ │   │ │',
        '│ C │   │ │ a │ │',
        '│   ├──►│ │   │ │',
        '└───┘   │ └───┘ │',
      ])
    })

    it(`LR, the edge declared first is the upper one ${mode} a layout provider`, () => {
      expect(
        rows(render(pair('LR', ...CASES['edge back first']!), hints)),
      ).toEqual([
        '│ ┌───┐ │   ┌───┐',
        '│ │   │ │◄──┤   │',
        '│ │ a │ │   │ C │',
        '│ │   │ ├──►│   │',
        '│ └───┘ │   └───┘',
      ])
    })

    for (const dir of ['LR', 'RL']) {
      for (const name of Object.keys(CASES)) {
        it(`${dir}, ${name}: nothing runs round the frame or into it ${mode} a layout provider`, () => {
          const lines = render(pair(dir, ...CASES[name]!), hints)
          // The frame's bottom wall is whole and nothing is drawn below it.
          expect(lines.at(-1)).toMatch(/^ *└─+┘$/)
          expect(lines.join('\n')).not.toMatch(/[▲▼┼┴┬]/)
          // The stand-in's box is whole: no stroke or arrowhead on its border.
          const box = rows(lines).map((l) =>
            dir === 'LR' ? l.slice(2, 7) : l.slice(-7, -2),
          )
          expect(box).toEqual(['┌───┐', '│   │', '│ a │', '│   │', '└───┘'])
          // One arrowhead a stroke: on the wall's outside and on C's face.
          const text = lines.join('\n')
          expect(text.split('►').length - 1).toBe(1)
          expect(text.split('◄').length - 1).toBe(1)
          expect(text).toMatch(dir === 'LR' ? /│◄─/ : /─►│ │/)
        })
      }
    }

    it(`LR: both labels are whole, each on its own stroke ${mode} a layout provider`, () => {
      expect(
        rows(render(pair('LR', ...CASES['labelled, exit first']!), hints)),
      ).toEqual([
        '│ ┌───┐ │           ┌───┐',
        '│ │   │ ├───one────►│   │',
        '│ │ a │ │   two     │ C │',
        '│ │   │ │◄─back─────┤   │',
        '│ └───┘ │  edge     └───┘',
      ])
    })

    it(`LR: a label on the edge back keeps a stroke cell after the arrowhead ${mode} a layout provider`, () => {
      expect(
        rows(render(pair('LR', ...CASES['one-character labels']!), hints)),
      ).toEqual([
        '│ ┌───┐ │        ┌───┐',
        '│ │   │ ├──x────►│   │',
        '│ │ a │ │        │ C │',
        '│ │   │ │◄─y─────┤   │',
        '│ └───┘ │        └───┘',
      ])
      const long = render(
        pair('LR', ...CASES['a label on the edge back only']!),
        hints,
      )
      expect(long.join('\n')).toContain('│◄─a longer label─')
    })

    it(`LR: the edge back alone is an entry from the left, as before ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart LR\n  subgraph S\n    a\n  end\n  C --> S\n',
        hints,
      )
      expect(lines.join('\n')).toContain('│ C ├──►│ │ a │ │')
    })

    it(`a target off the stand-in's row keeps its routing ${mode} a layout provider`, () => {
      // Two members: `C` is centred on the frame, between the members' rows.
      const src =
        'flowchart LR\n  subgraph S\n    a\n    b\n  end\n  S --> C\n  C --> S\n'
      const text = render(src, hints).join('\n')
      expect(text.split(/[►◄▲▼]/).length - 1).toBe(2)
    })

    it(`a chain in the frame, whose exit and entry stand on different members, keeps the routing ${mode} a layout provider`, () => {
      const src =
        'flowchart LR\n  subgraph S\n    a --> b\n  end\n  S --> C\n  C --> S\n'
      const text = render(src, hints).join('\n')
      expect(text).toContain('│ │ a ├────►│ b │ ├──►│ C │')
      expect(text).not.toContain('◄')
    })

    it(`a node between the frame and the target is not drawn through ${mode} a layout provider`, () => {
      const src =
        'flowchart LR\n  subgraph S\n    a\n  end\n  S --> C\n  C --> S\n  S --> D\n  D --> C\n'
      const lines = render(src, hints)
      const row = lines.findIndex(
        (l) => l.includes('│ D │') || l.includes('│ D ├'),
      )
      expect(row).toBeGreaterThan(0)
      // D's box is whole: no stroke crosses its face rows.
      const at = lines[row]!.indexOf('D')
      for (const r of [row - 1, row + 1]) {
        expect(lines[r]!.slice(at - 2, at + 3)).toBe('│   │')
      }
    })

    for (const dir of ['TD', 'BT']) {
      it(`${dir} is drawn as before: two strokes below the wall ${mode} a layout provider`, () => {
        const text = render(pair(dir, ...CASES['exit first']!), hints).join(
          '\n',
        )
        expect(text).toMatch(dir === 'TD' ? /│ ▲\n/ : /▲ │\n/)
        expect(text).not.toMatch(/[◄►]/)
      })
    }
  }

  for (const [name, edges] of Object.entries(CASES)) {
    for (const dir of ['LR', 'RL']) {
      it(`snapshots SVG and ASCII: ${name}, ${dir}`, () => {
        const src = pair(dir, ...edges)
        expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
        expect(render(src, false).join('\n')).toMatchSnapshot('ascii-grid')
        expect(render(src, true).join('\n')).toMatchSnapshot('ascii-hints')
      })
    }
  }
})

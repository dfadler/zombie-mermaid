/**
 * #3295: a labelled vertical cluster exit. mermaid@12.3.0 starts the edge on
 * the cluster's border and centres the label on it, the line showing on both
 * sides (headless, `S -->|x| C`: `[112,135] [112,239]` from the cluster's
 * bottom wall at y 12 + 123, label at (112, 187)). The gap between the wall
 * and the target has a stroke row, a row per label line, a stroke row and the
 * arrowhead's row at any `paddingY`, and the label sits on the stroke there.
 * Without and with a layout provider. SVG snapshots are at the end (the SVG
 * already drew these as mermaid does; they pin the pair of renderers).
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'
import { crossingCount } from '../packages/ascii-renderer/src/stroke-crossings.ts'

const render = (src: string, hints: boolean, paddingY = 5): string[] => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(src, { colorMode: 'none', paddingY })
      .split('\n')
      .map((l) => l.trimEnd())
  } finally {
    registerAsciiLayout(undefined)
  }
}

const WIDE = 'a long label here'
const beside = (first: string): string =>
  `flowchart TD\n  ${first}\n  subgraph S\n    a\n  end\n  D --> E\n  S -->|${WIDE}| C\n`

const exit = (dir: string, label: string): string =>
  `flowchart ${dir}\n  subgraph S\n    a\n  end\n  S -->|${label}| C\n`

/** The trimmed rows after the first line matching `wall`, up to the arrowhead. */
const below = (lines: string[], wall: RegExp, head = '▼'): string[] => {
  const gap = lines.slice(lines.findIndex((l) => wall.test(l)) + 1)
  return gap
    .slice(0, gap.findIndex((l) => l.includes(head)) + 1)
    .map((l) => l.trim())
}

describe('a labelled vertical exit starts on the wall with the line on both sides of its label (#3295)', () => {
  for (const hints of [false, true]) {
    const mode = hints ? 'with' : 'without'

    for (const paddingY of [1, 3, 5]) {
      it(`TD paddingY ${paddingY} ${mode} a layout provider`, () => {
        const lines = render(exit('TD', 'x'), hints, paddingY)
        const wall = lines.findIndex((l) => l.startsWith('└'))
        expect(lines[wall]).toMatch(/^└─+┬─+┘$/)
        expect(below(lines, /^└/)).toEqual(['│', 'x', '│', '▼'])
        // The member's border is whole and no stroke runs inside the cluster.
        expect(lines[wall - 2]).toMatch(/^│ └─+┘ │$/)
        expect(lines[wall - 1]).toMatch(/^│ +│$/)
      })

      it(`BT paddingY ${paddingY} ${mode} a layout provider`, () => {
        const lines = render(exit('BT', 'x'), hints, paddingY)
        const wall = lines.findIndex(
          (l) => l.startsWith('┌') && l.includes('┴'),
        )
        expect(lines[wall]).toMatch(/^┌─+┴─+┐$/)
        const gap = lines.slice(0, wall).map((l) => l.trim())
        expect(gap.slice(gap.indexOf('▲'))).toEqual(['▲', '│', 'x', '│'])
      })
    }

    it(`LR and RL keep their label on the run ${mode} a layout provider`, () => {
      for (const dir of ['LR', 'RL']) {
        const out = render(exit(dir, 'x'), hints).join('\n')
        expect(out).toMatch(/─x─|─ x ─|x/)
        expect(out.split('x').length - 1).toBe(1)
      }
    })

    it(`a wide label is drawn whole on the stroke ${mode} a layout provider`, () => {
      const lines = render(exit('TD', 'a long label'), hints)
      expect(below(lines, /^└─+┬─+┘$/)).toEqual(['│', 'a long label', '│', '▼'])
    })

    // The old case 3: at paddingY 3 with another stroke beside the gap the exit
    // kept its start on the inner node. mermaid@12.3.0: `[112,135] [112,263]`
    // from the wall, the label mid-stroke.
    it(`a label with a stroke beside the gap starts on the wall, whole ${mode} a layout provider`, () => {
      for (const first of ['', 'Fwide_wide_wide', 'X']) {
        const lines = render(beside(first).replace('\n  \n', '\n'), hints, 3)
        const out = lines.join('\n')
        expect(out.split(WIDE).length - 1).toBe(1)
        expect(out).toMatch(/└─+┬─+┘/)
        expect(out).not.toMatch(/└─+┼─+┘/)
        const at = lines.findIndex((l) => l.includes(WIDE))
        const col = lines[at]!.indexOf(WIDE) + Math.floor(WIDE.length / 2)
        expect(lines[at - 1]![col]).toBe('│')
        expect(lines[at + 1]![col]).toBe('│')
      }
    })

    // mermaid@12.3.0, `S <-->|x| C`: `[112,135] [112,239]`, label (112, 187).
    it(`an arrowhead on the wall keeps a stroke row before the label ${mode} a layout provider`, () => {
      const lines = render(exit('TD', 'x').replace('-->', '<-->'), hints)
      expect(below(lines, /^└─+┬─+┘$/)).toEqual(['▲', '│', 'x', '│', '▼'])
    })

    // mermaid@12.3.0, `S -->|x| T`: `[112,135] [112,239]` wall to wall, label
    // (112, 187). `S -->|x| b` (b in T): `[112,135] [112,239] [112,300]`, T's
    // wall at 249, label (112, 187): between the two frames.
    it(`an exit into another frame has its label between the frames ${mode} a layout provider`, () => {
      const two = (to: string): string =>
        `flowchart TD\n  subgraph S\n    a\n  end\n  subgraph T\n    b\n  end\n  S -->|x| ${to}\n`
      expect(below(render(two('T'), hints), /^└─+┬─+┘$/)).toEqual([
        '│',
        'x',
        '│',
        '▼',
      ])
      const lines = render(two('b'), hints)
      const wall = lines.findIndex((l) => /^└─+┬─+┘$/.test(l))
      const next = lines.findIndex((l) => /^┌─+┼─+┐$/.test(l))
      expect(lines.slice(wall + 1, next).map((l) => l.trim())).toEqual([
        '│',
        'x',
        '│',
        '│',
      ])
    })

    // mermaid@12.3.0, S inside O: `[136,186] [136,220] [136,324]`, O's wall at
    // 210, label (136, 272): past the outer frame.
    it(`an exit of a nested frame has its label past the outer frame ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart TD\n  subgraph O\n    subgraph S\n      a\n    end\n  end\n  S -->|x| C\n',
        hints,
      )
      expect(below(lines, /^└─+┼─+┘$/)).toEqual(['│', 'x', '│', '▼'])
      expect(lines.some((l) => /^│ └─+┬─+┘ │$/.test(l))).toBe(true)
    })

    // mermaid@12.3.0, the same in BT: O's wall at 174, label (136, 112).
    it(`BT: an exit of a nested frame has its label past the outer frame's title band ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart BT\n  subgraph O\n    subgraph S\n      a\n    end\n  end\n  S -->|x| C\n',
        hints,
      )
      const wall = lines.findIndex((l) => /^┌─+┼─+┐$/.test(l))
      const gap = lines.slice(0, wall).map((l) => l.trim())
      expect(gap.slice(gap.indexOf('▲'))).toEqual(['▲', '│', 'x', '│'])
    })

    it(`a frame round both ends adds no rows ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart TD\n  subgraph O\n    subgraph S\n      a\n    end\n    C\n  end\n  S -->|x| C\n',
        hints,
      )
      expect(
        below(lines, /^│ └─+┬─+┘ │$/).map((l) => l.replace(/^│ +| +│$/g, '')),
      ).toEqual(['│', '│', '│', 'x', '│', '│', '│', '▼'])
    })

    // mermaid@12.3.0, `S -->|one<br/>two| C` + `C -->|back<br/>edge| S`: two
    // strokes, `[82,135] ... [90,263]` and `[134,263] ... [142,135]`, labels at
    // (82, 199) and (142, 199): side by side, one height, each on its own, the
    // edge declared first on the left.
    for (const dir of ['TD', 'BT']) {
      it(`${dir}: an exit and the edge back have their labels on the same rows, each beside its own stroke ${mode} a layout provider`, () => {
        const lines = render(
          `flowchart ${dir}\n  subgraph S\n    a\n  end\n  S -->|one<br/>two| C\n  C -->|back<br/>edge| S\n`,
          hints,
        )
        const at = lines.findIndex((l) => l.includes('one'))
        expect(lines[at]!.trim()).toBe('one │ │ back')
        expect(lines[at + 1]!.trim()).toBe('two │ │ edge')
        // The exit leaves the wall on its own stroke (the tee is over it); the
        // edge back ends on the wall, its arrowhead outside the frame, as
        // mermaid ends it on the cluster's border ([142,135], the wall's y).
        const wall = lines.findIndex((l) => /^[└┌]─+[┬┴]─+[┘┐]$/.test(l))
        expect(lines[wall]!.search(/[┬┴]/)).toBe(lines[at]!.indexOf('│'))
        const head = dir === 'TD' ? '▲' : '▼'
        const next = lines[wall + (dir === 'TD' ? 1 : -1)]!
        expect(next.indexOf(head)).toBe(lines[at]!.lastIndexOf('│'))
        const inside =
          dir === 'TD' ? lines.slice(0, wall) : lines.slice(wall + 1)
        expect(inside.join('\n')).not.toMatch(/[▲▼]/)
        // Nothing of either label is on the wall or inside the frame.
        for (const l of lines) {
          if (/[┌└│].*(back|edge|one|two).*[┐┘│]$/.test(l))
            expect(l).toMatch(/^ /)
        }
      })
    }

    // mermaid@12.3.0 with the edge back declared first: `C --> S` at x 82,
    // `S --> C` at x 142, in TD and in BT.
    it(`the edge back is on the left when it is declared first ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart TD\n  subgraph S\n    a\n  end\n  C -->|back<br/>edge| S\n  S -->|one<br/>two| C\n',
        hints,
      )
      const at = lines.findIndex((l) => l.includes('one'))
      expect(lines[at]!.trim()).toBe('back │ │ one')
      expect(lines[at + 1]!.trim()).toBe('edge │ │ two')
      const wall = lines.findIndex((l) => /^└─+┬─+┘$/.test(l))
      expect(lines[wall + 1]!.indexOf('▲')).toBe(lines[at]!.indexOf('│'))
    })

    // The edge back with no exit beside it: mermaid@12.3.0, `C --> S` with C
    // below S (`S --> D`, `D --> C` rank it there), ends on the border too.
    it(`an edge straight back into a frame ends on its wall ${mode} a layout provider`, () => {
      for (const dir of ['TD', 'BT']) {
        const lines = render(
          `flowchart ${dir}\n  subgraph S\n    a\n  end\n  S --> C\n  C --> S\n`,
          hints,
        )
        const wall = lines.findIndex((l) => /^[└┌]─+[┬┴]─+[┘┐]$/.test(l))
        const head = dir === 'TD' ? '▲' : '▼'
        expect(lines[wall + (dir === 'TD' ? 1 : -1)]).toContain(head)
        const inside =
          dir === 'TD' ? lines.slice(0, wall) : lines.slice(wall + 1)
        expect(inside.join('\n')).not.toMatch(/[▲▼]/)
      }
    })

    // A third edge spreads the three over ports, so the pair is not drawn as
    // two shifted strokes: each label still keeps to its own side.
    it(`a pair beside a third edge keeps both labels in the gap ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart TD\n  subgraph S\n    a\n  end\n  S -->|one<br/>two| C\n  C -->|back<br/>edge| S\n  S --> C\n',
        hints,
      )
      const wall = lines.findIndex((l) => l.startsWith('└'))
      expect(lines[wall]).not.toMatch(/[a-z]/)
      expect(lines.slice(wall + 1).some((l) => /\bone\b/.test(l))).toBe(true)
    })

    // The gap is sized for the longer label of the two, and for the edge
    // back's label alone.
    it(`the edge back alone has its label in the gap ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart TD\n  subgraph S\n    a\n  end\n  S --> C\n  C -->|y| S\n',
        hints,
      )
      const wall = lines.findIndex((l) => l.startsWith('└'))
      expect(lines[wall]).toMatch(/^└─+┬─+┘$/)
      expect(lines.slice(wall + 1, wall + 5).map((l) => l.trim())).toEqual([
        '│ ▲',
        '│ │ y',
        '│ │',
        '▼ │',
      ])
    })

    it(`a longer label on the edge back has its rows ${mode} a layout provider`, () => {
      const lines = render(
        'flowchart TD\n  subgraph S\n    a\n  end\n  S -->|a long label| C\n  C -->|back<br/>edge| S\n',
        hints,
      )
      const wall = lines.findIndex((l) => l.startsWith('└'))
      expect(lines.slice(wall + 1, wall + 6).map((l) => l.trim())).toEqual([
        '│ ▲',
        'a long label │ │ back',
        '│ │ edge',
        '│ │',
        '▼ │',
      ])
    })

    // An exit that jogs to its target (two members, the target under the
    // middle) still starts on the wall, its label on the jog.
    it(`an exit that jogs below the wall starts on the wall ${mode} a layout provider`, () => {
      const out = render(
        'flowchart TD\n  subgraph S\n    a\n    b\n  end\n  S -->|x| C\n',
        hints,
      ).join('\n')
      expect(out).toMatch(/└─+┬─+┘/)
      expect(out).not.toContain('┼')
      expect(out.split('x').length - 1).toBe(1)
    })

    // A label of two or more lines cannot sit beside the arrowhead: the gap
    // grows (grid.ts) and the exit starts on the wall, the line showing on
    // both sides of the label. mermaid@12.3.0, `one<br/>two`: the edge runs
    // [112,135] [112,263] from the cluster's bottom wall (y 12 + 123), the
    // label mid-stroke at (112, 199), line above and below it.
    const LABELS: [string, string[]][] = [
      ['one<br/>two', ['one', 'two']],
      ['one<br/>two<br/>three', ['one', 'two', 'three']],
      ['one<br/>two<br/>three<br/>four', ['one', 'two', 'three', 'four']],
    ]
    for (const [label, words] of LABELS) {
      for (const paddingY of [3, 5]) {
        it(`TD paddingY ${paddingY}: ${words.length} lines sit on the stroke below the wall ${mode} a layout provider`, () => {
          const lines = render(exit('TD', label), hints, paddingY)
          const wall = lines.findIndex((l) => l.startsWith('└'))
          expect(lines[wall]).toMatch(/^└─+┬─+┘$/)
          const gap = lines.slice(wall + 1).map((l) => l.trim())
          const end = gap.indexOf('▼')
          // A stroke row, the label a row per line, a stroke row, the
          // arrowhead: the label is centred on the stroke the reader sees.
          expect(gap.slice(0, end + 1)).toEqual(['│', ...words, '│', '▼'])
          // The member's border is whole and no stroke runs inside the cluster.
          expect(lines[wall - 2]).toMatch(/^│ └─+┘ │$/)
          expect(lines[wall - 1]).toMatch(/^│ +│$/)
        })

        it(`BT paddingY ${paddingY}: ${words.length} lines sit on the stroke above the wall ${mode} a layout provider`, () => {
          const lines = render(exit('BT', label), hints, paddingY)
          const wall = lines.findIndex(
            (l) => l.startsWith('┌') && l.includes('┴'),
          )
          expect(lines[wall]).toMatch(/^┌─+┴─+┐$/)
          const gap = lines.slice(0, wall).map((l) => l.trim())
          const head = gap.indexOf('▲')
          expect(gap.slice(head)).toEqual(['▲', '│', ...words, '│'])
          // Nothing of the label is left inside the frame.
          for (const w of words)
            expect(lines.slice(wall).join('\n')).not.toContain(w)
        })
      }
    }

    it(`LR keeps its gap: the rows are a vertical flow's ${mode} a layout provider`, () => {
      const lines = render(exit('LR', 'one<br/>two'), hints)
      expect(lines.join('\n')).toContain('one')
      expect(lines.length).toBe(render(exit('LR', 'x'), hints).length)
    })
  }

  // mermaid@12.3.0, two exits to one target: `[82,135] ... [90,263]` and
  // `[142,135] ... [134,263]`, both from the bottom wall to C's top face, labels
  // at (78, 195) and (138, 195). Our strokes are two cells apart, too close for
  // a label on each, so each label sits beside its own stroke on the same rows.
  const PAIR =
    '  subgraph S\n    a\n  end\n  S -->|one<br/>two| C\n  S -->|three<br/>four| C\n'
  for (const hints of [false, true]) {
    for (const dir of ['TD', 'BT']) {
      it(`${dir}: two labelled exits to one target leave the wall side by side ${hints ? 'with' : 'without'} a layout provider`, () => {
        const lines = render(`flowchart ${dir}\n${PAIR}`, hints)
        const at = lines.findIndex((l) => l.includes('one'))
        expect(lines[at]!.trim()).toBe('one │ │ three')
        expect(lines[at + 1]!.trim()).toBe('two │ │ four')
        expect(lines[at - 1]!.trim()).toBe('│ │')
        expect(lines[at + 2]!.trim()).toBe('│ │')
        // Both on the wall, nothing out of the member's side.
        expect(lines.some((l) => /^[└┌]─+[┬┴]─[┬┴]─+[┘┐]$/.test(l))).toBe(true)
        expect(lines.join('\n')).not.toMatch(/[├┤┼]/)
      })
    }
  }

  it('two exits, one of them unlabelled, leave the wall side by side', () => {
    const lines = render(
      'flowchart TD\n  subgraph S\n    a\n  end\n  S --> C\n  S -->|three| C\n',
      false,
    )
    expect(lines.some((l) => /^└─+┬─┬─+┘$/.test(l))).toBe(true)
    expect(lines.map((l) => l.trim())).toContain('│ │ three')
  })

  // The pair would take both cells of C's facing side, and a third edge into
  // C would share one and lose its arrowhead. mermaid@12.3.0 ends all four
  // apart on C's top face (x 164, 190, 217, 243).
  for (const dir of ['TD', 'BT']) {
    it(`${dir}: every edge into a target keeps its own arrowhead beside two exits`, () => {
      const lines = render(
        `flowchart ${dir}\n  subgraph S\n    a\n    b\n    a --> b\n  end\n  S -->|x0| C\n  a -->|lab1| C\n  a --> C\n  S --> C\n`,
        false,
      )
      // Four into C, and a --> b.
      expect(lines.join('').match(/[▲▼◄►]/g)).toHaveLength(5)
    })
  }

  it('counts a crossing at a point a straight run passes through, not a fork', () => {
    const down = [
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 4 },
    ]
    const across = [
      { x: 0, y: 2 },
      { x: 4, y: 2 },
    ]
    expect(crossingCount(down, across)).toBe(1)
    expect(crossingCount(across, down)).toBe(1)
    // A run that forks off the stroke.
    expect(
      crossingCount(down, [
        { x: 2, y: 2 },
        { x: 4, y: 2 },
      ]),
    ).toBe(0)
  })

  // Where the two strokes would add a crossing mermaid@12.3.0 does not have
  // (it orders the ports so that it does not), the grid's route stays.
  const REFUSED: [string, string][] = [
    [
      'a stroke would cross a member edge',
      'S -->|x0| E\n  S --> E\n  C --> D\n  a -->|longer one3| D',
    ],
    [
      'a stroke would cross a fan beside an exit and a member edge',
      'S --> C\n  a -->|x1| C\n  S --> D\n  S --> D\n  S -->|lab4| D',
    ],
  ]
  for (const [name, edges] of REFUSED) {
    for (const dir of ['TD', 'BT']) {
      it(`${dir}: no straight pair where ${name}`, () => {
        const out = render(
          `flowchart ${dir}\n  subgraph S\n    a\n  end\n  ${edges}\n`,
          false,
        ).join('\n')
        // Two exit tees on the frame's flow-side wall.
        expect(out).not.toMatch(
          dir === 'TD' ? /└─*┬[─┼]*┬[─┼]*┘/ : /┌─*┴[─┼]*┴[─┼]*┐/,
        )
      })
    }
  }

  // With no room left of the first stroke its label would be drawn over the
  // wall: such a pair keeps the second exit round the frame's side.
  it('two exits keep a side lane when the first label has no room beside its stroke', () => {
    const lines = render(
      'flowchart TD\n  subgraph S\n    a\n  end\n  S -->|a much longer label| C\n  S -->|another long one here| C\n',
      false,
    )
    expect(lines.find((l) => l.startsWith('└'))).not.toMatch(/[a-z]/)
    expect(lines.join('\n')).toContain('a much longer label')
    expect(lines.join('\n')).toContain('another long one here')
    expect(lines.join('\n')).toContain('◄')
  })

  // Three exits to one target fan out below the wall: the first leg of each is
  // too short for a label row, so the labels keep their row above the heads.
  it('sibling exits with a short first leg keep their labels on the last row', () => {
    const lines = render(
      'flowchart TD\n  subgraph S\n    a\n  end\n  S -->|1| T\n  S -->|2| T\n  S -->|3| T\n',
      false,
    )
    const at = lines.findIndex((l) => l.trim() === '1 2 3')
    expect(lines[at + 1]!.trim()).toBe('▼ ▼ ▼')
    expect(lines[at - 1]!.trim()).toBe('│ │ │')
  })

  // A bent exit (its target sits between two sources) is not this case: the
  // label keeps its place on the first leg.
  it('a bent exit keeps its label where it was', () => {
    const lines = render(
      'flowchart TD\n  subgraph S\n    a\n  end\n  A --> C\n  S -->|x| C\n',
      false,
    )
    const wall = lines.findIndex((l) => /^└─+┬─+┘/.test(l))
    expect(
      lines.slice(wall + 1, wall + 5).map((l) => l.trim().split(/\s+/)[0]),
    ).toEqual(['│', 'x', '│', '│'])
    expect(lines.join('\n')).toContain('└►')
  })

  // Both renderers, each case in TD and BT, on the grid and with ELK hints.
  const CASES: [string, string][] = [
    ['one line', 'S -->|x| C'],
    [
      'two exits to one target',
      'S -->|one<br/>two| C\n  S -->|three<br/>four| C',
    ],
    [
      'an exit and the edge back',
      'S -->|one<br/>two| C\n  C -->|back<br/>edge| S',
    ],
    ['a stroke beside the gap', 'D --> E\n  S -->|a long label here| C'],
  ]
  for (const [name, edges] of CASES) {
    for (const dir of ['TD', 'BT']) {
      it(`snapshots SVG and ASCII: ${name}, ${dir}`, () => {
        const src = `flowchart ${dir}\n  subgraph S\n    a\n  end\n  ${edges}\n`
        expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
        expect(render(src, false).join('\n')).toMatchSnapshot('ascii-grid')
        expect(render(src, true).join('\n')).toMatchSnapshot('ascii-hints')
      })
    }
  }
})

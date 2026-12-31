/**
 * #3318: a face that holds a bundled end (the far end of a fan-out's trunk)
 * beside other ends. mermaid@12.3.0 gives every end of a face a port of its own,
 * in one order along it. The grid kept such a face on its own placement, where
 * the ends shared cells and one stroke crossed another's stem. With a layout
 * provider, in a vertical flow, the other ends now take ELK's order round the
 * bundled end, which stays on its routed cell; a face of four or more ends grows
 * to hold them two cells apart. Without a provider nothing changes.
 * The SVG snapshots pin that renderer's output for the same sources: it draws
 * ELK's own ports already, and this change leaves it alone.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { renderMermaidSVG } from '../packages/svg-renderer/src/index.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const render = (source: string, hints: boolean): string => {
  if (hints) registerAsciiLayout(asciiLayoutProvider)
  try {
    return renderMermaidASCII(source, { colorMode: 'none' })
  } finally {
    registerAsciiLayout(undefined)
  }
}

/** The row that leads into the top border of the box holding `text`, and that border. */
const above = (out: string, text: string): [string, string] => {
  const rows = out.split('\n')
  let y = rows.findIndex((r) => r.includes(` ${text} `))
  while (!/[╭┌]/.test(rows[y]!)) y--
  return [rows[y - 1]!, rows[y]!]
}

const cells = (row: string): number[] =>
  [...row].flatMap((c, x) => (c === ' ' ? [] : [x]))

/** Seed 45 of the property sweep, the sample in the issue. */
const four = (dir: string, target = '(["zRy"])'): string => `flowchart ${dir}
  n0["992Qm"]
  n1("728")
  n2${target}
  n3["1J48"]
  n2 -->|A| n0
  n1 --> n0
  n1 --> n2
  n0 --> n3
  n3 -->|0| n2
  n2 -->|Aa| n0
`

/** The same without `n2 -->|A| n0`: the trunk and two more ends. */
const three = `flowchart TD
  n0["992Qm"]
  n1("728")
  n2(["zRy"])
  n3["1J48"]
  n1 --> n0
  n1 --> n2
  n0 --> n3
  n3 -->|0| n2
  n2 -->|Aa| n0
`

/** Two fan-outs whose trunks both end on `T`, and a labelled edge out of it. */
const twoTrunks = `flowchart TD
  P --> Q
  P --> T
  R --> S
  R --> T
  T -->|back| P
`

/** A fan-out's trunk and one other end. */
const two = `flowchart TD
  P --> Q
  P --> T
  T -->|back| P
`

describe('the ends of a face take ELK order round a bundled end (#3318)', () => {
  it('four ends, TD: a cell each, two apart, in mermaid order, the box grown', () => {
    const out = render(four('TD'), true)
    const [lead, border] = above(out, 'zRy')
    const ends = cells(lead)
    // mermaid@12.3.0 (x 139, 170, 200, 231): `A` out, `0` in, `Aa` out, the trunk in.
    expect(ends.map((x) => lead[x])).toEqual(['│', '▼', '│', '▼'])
    expect(ends.map((x) => border[x])).toEqual(['┴', '─', '┴', '─'])
    expect(ends.map((x) => x - ends[0]!)).toEqual([0, 2, 4, 6])
    // The trunk keeps the face's middle cell, straight under `728`'s stem.
    const stem = out.split('\n')[5]!.indexOf('│')
    expect(ends[3]).toBe(stem)
    expect(
      Math.floor((border.indexOf('╭') + border.lastIndexOf('╮')) / 2),
    ).toBe(stem)
    // Every end has a blank cell or the border's corner beyond it.
    expect(border.indexOf('╭')).toBeLessThan(ends[0]!)
    expect(out).not.toContain('┼')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(four('TD'))).toMatchSnapshot('svg')
  })

  it('four ends, TD without a layout provider: the grid keeps its own placement', () => {
    const out = render(four('TD'), false)
    // The box is not grown: `zRy` in its label-sized stadium.
    expect(out).toContain('( zRy  )')
    expect(out).toMatchSnapshot('ascii')
  })

  it('four ends, LR: a horizontal flow keeps its own placement', () => {
    const out = render(four('LR'), true)
    expect(out).toContain('( zRy  )')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(four('LR'))).toMatchSnapshot('svg')
  })

  it('four ends on a decision: its slants keep their own placement', () => {
    const src = four('TD', '{"zRy"}')
    const out = render(src, true)
    // A decision is as wide as its label makes it, not grown per end.
    expect(out).toContain('< zRy  >')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('three ends: ordered round the trunk, the box as wide as its label', () => {
    const out = render(three, true)
    const [lead, border] = above(out, 'zRy')
    const ends = cells(lead)
    // mermaid@12.3.0 (x 150, 188, 225): `0` in, `Aa` out, the trunk in.
    expect(ends.map((x) => lead[x])).toEqual(['▼', '│', '▼'])
    expect(ends.map((x) => border[x])).toEqual(['─', '┴', '─'])
    expect(ends.map((x) => x - ends[0]!)).toEqual([0, 2, 4])
    expect(out).toContain('(  zRy   )')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(three)).toMatchSnapshot('svg')
  })

  it('four ends, one of them invisible: the face is not ordered, so the box is not grown', () => {
    // `hintedFaces` keeps a face with an invisible end on the grid's placement.
    const src = four('TD').replace('n2 -->|A| n0', 'n2 ~~~ n0')
    const out = render(src, true)
    expect(out).toContain('( zRy  )')
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(src)).toMatchSnapshot('svg')
  })

  it('two trunks on one face: both stay as routed', () => {
    const out = render(twoTrunks, true)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(twoTrunks)).toMatchSnapshot('svg')
  })

  it('a trunk and one other end: nothing to order', () => {
    const out = render(two, true)
    expect(out).toMatchSnapshot('ascii')
    expect(renderMermaidSVG(two)).toMatchSnapshot('svg')
  })
})

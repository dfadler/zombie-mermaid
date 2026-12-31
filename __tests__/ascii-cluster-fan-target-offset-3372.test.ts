/**
 * #3372: the target of a top-to-bottom cluster-exit fan.
 *
 * mermaid@12.3.0 (`scripts/lib/oracle-layout.ts`) centres the target on the
 * siblings' entries, not under the cluster: with another exit of the cluster on
 * one side the siblings' ports lie off the frame's middle, and `T` goes with
 * them. `Five`: `a` at x 113, `T` at x 88 with entries 44 to 132; `Six`: 119 and
 * 88; `Nine`: 133 and 113. `No Other Exit` has `T` under `a` (both 112).
 *
 * The grid drew `T` in the cluster's column, two columns (Five, Six) or one
 * (Nine) off its entries' middle. Its box is now drawn that many columns off its
 * grid cell (`AsciiNode.drawOffset`) and every other stroke end at it moves
 * along. Without a provider there are no hints and no fan (the `ascii-grid`
 * snapshots in ascii-cluster-exit-siblings-faces-2913 are unchanged). The SVG and
 * ASCII snapshots of the gallery fans are in ascii-cluster-fan-2886.
 */
import { describe, expect, it } from 'vitest'
import { registerAsciiLayout } from '@zombie-mermaid/ascii-renderer'
import { renderMermaidASCII } from '../packages/ascii-renderer/src/index.ts'
import { samples } from '../samples/samples-data.ts'
import { asciiLayoutProvider } from '../src/ascii-layout-provider.ts'

const withHints = <T>(run: () => T): T => {
  registerAsciiLayout(asciiLayoutProvider)
  try {
    return run()
  } finally {
    registerAsciiLayout(undefined)
  }
}

const sample = (name: string, dir: string): string =>
  samples
    .find((s) => s.title.includes(name))!
    .source.replace(/^(\s*flowchart)\s+\w+/, `$1 ${dir}`)

const draw = (src: string): string[] =>
  withHints(() => renderMermaidASCII(src, { colorMode: 'none' }).split('\n'))

/** The columns of `T`'s box, and of the arrowheads on the row against its flow-side border. */
const target = (
  lines: string[],
  dir: string,
): { box: [number, number]; heads: number[] } => {
  const row = lines.findIndex((l) => /│ +T +│/.test(l))
  const from = lines[row]!.search(/│ +T +│/)
  const to = from + lines[row]!.match(/│ +T +│/)![0].length - 1
  const [head, step] = dir === 'TD' ? ['▼', -1] : ['▲', 1]
  let at = row
  while (!lines[at]!.includes(head)) at += step
  const heads = [...lines[at]!]
    .map((c, x) => (c === head && x > from && x < to ? x : -1))
    .filter((x) => x >= 0)
  return { box: [from, to], heads }
}

const middle = (list: number[]): number =>
  (Math.min(...list) + Math.max(...list)) / 2

const WITH_EDGES = `
  T --> V
  W --> T`

describe("a top-to-bottom fan's target is centred on its entries (#3372)", () => {
  for (const dir of ['TD', 'BT'] as const) {
    for (const [name, siblings] of [
      ['Five Cluster Exit', 5],
      ['Six Cluster Exit', 6],
      ['Nine Cluster Exit', 9],
    ] as const) {
      it(`${name} ${dir}: the box's middle is the entries' middle`, () => {
        const { box, heads } = target(draw(sample(name, dir)), dir)
        expect(heads).toHaveLength(siblings)
        // Main: two columns off (Five, Six), one (Nine).
        expect(Math.abs(middle(box) - middle(heads))).toBeLessThanOrEqual(0.5)
      })
    }

    it(`No Other Exit ${dir}: the target stays under the cluster, as mermaid has it`, () => {
      const lines = draw(sample('No Other Exit', dir))
      const { box } = target(lines, dir)
      // Under the cluster's member (real: `a` and `T` both at x 112).
      const member = lines.find((l) => /│ +a +│/.test(l))!
      const from = member.search(/│ +a +│/)
      const to = from + member.match(/│ +a +│/)![0].length - 1
      expect(middle(box)).toBe(middle([from, to]))
    })
  }

  it('the other strokes at the target move with its box', () => {
    const lines = draw(sample('Five Cluster Exit', 'TD') + WITH_EDGES)
    const { box, heads } = target(lines, 'TD')
    // The five siblings and `W --> T`, each inside the box.
    expect(heads).toHaveLength(6)
    // `T --> V` leaves the bottom border at the box's middle.
    const bottom = lines.find(
      (l, i) => i > 0 && /│ +T +│/.test(lines[i - 2] ?? '') && l.includes('┬'),
    )!
    expect(bottom.indexOf('┬')).toBe(middle(box))
    // And the stroke runs on from that cell.
    const below = lines[lines.indexOf(bottom) + 1]!
    expect(below[middle(box)]).toBe('│')
  })

  it('a target whose own exits are bundled keeps its grid cell: the trunk meets its middle', () => {
    const lines = draw(
      sample('Five Cluster Exit', 'TD') + '\n  T --> V\n  T --> W',
    )
    const { box } = target(lines, 'TD')
    const bottom = lines.find(
      (l, i) => /│ +T +│/.test(lines[i - 2] ?? '') && l.includes('┬'),
    )!
    expect(bottom.indexOf('┬')).toBe(middle(box))
  })
  it("a label on the target's own exit stays on its stroke", () => {
    const lines = draw(sample('Five Cluster Exit', 'TD') + '\n  T -->|x| V')
    const row = lines.findIndex((l) => /^ *x *$/.test(l))
    expect(row).toBeGreaterThan(0)
    expect(lines[row - 1]![lines[row]!.indexOf('x')]).toBe('│')
  })
})

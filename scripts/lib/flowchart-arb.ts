/**
 * The generated-flowchart arbitrary of the property tests (#1860), shared with
 * the corpus check (`scripts/ascii-corpus.ts`), which samples it by seed.
 */
import fc from 'fast-check'

const DIRECTIONS = ['TD', 'LR', 'RL', 'BT'] as const
const SHAPES: ReadonlyArray<readonly [string, string]> = [
  ['[', ']'],
  ['(', ')'],
  ['{', '}'],
  ['([', '])'],
]
const EDGES = ['-->', '---', '-.->', '==>'] as const

const label = fc.stringMatching(/^[A-Za-z0-9]{1,8}$/)

/** A small valid flowchart: 1-6 uniquely-id'd nodes, 0-8 edges between them. */
export const flowchartArb: fc.Arbitrary<string> = fc
  .record({
    dir: fc.constantFrom(...DIRECTIONS),
    nodes: fc.array(fc.tuple(fc.constantFrom(...SHAPES), label), {
      minLength: 1,
      maxLength: 6,
    }),
  })
  .chain(({ dir, nodes }) =>
    fc
      .array(
        fc.record({
          from: fc.nat(nodes.length - 1),
          to: fc.nat(nodes.length - 1),
          op: fc.constantFrom(...EDGES),
          text: fc.option(label, { nil: undefined }),
        }),
        { maxLength: 8 },
      )
      .map((edges) => {
        const lines = [`flowchart ${dir}`]
        nodes.forEach(([[o, c], text], i) =>
          lines.push(`  n${i}${o}"${text}"${c}`),
        )
        for (const e of edges) {
          const op = e.text ? `${e.op}|${e.text}|` : e.op
          lines.push(`  n${e.from} ${op} n${e.to}`)
        }
        return lines.join('\n')
      }),
  )

const FRAME_LABELS = ['', '', 'x', 'lab', 'longer one', 'one<br/>two']

/**
 * `count` small flowcharts with one subgraph, most edges addressed from its id:
 * exits side by side, back edges into the frame, edges of a member beside them,
 * labels of several words. The same list every time. Not a fast-check arbitrary,
 * so the sources that first showed a real defect (109: a label lost; 616: an
 * arrowhead lost) keep their numbers.
 */
export function subgraphSources(count: number): string[] {
  let state = 12345
  const next = (n: number): number => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return (state >> 8) % n
  }
  return Array.from({ length: count }, () => {
    const inner = ['a', 'b'].slice(0, 1 + next(2))
    const outer = ['C', 'D', 'E'].slice(0, 1 + next(3))
    const all = [...inner, ...outer]
    const lines = [
      'flowchart TD',
      '  subgraph S',
      ...inner.map((n) => `    ${n}`),
    ]
    if (inner.length > 1 && next(2)) lines.push('    a --> b')
    lines.push('  end')
    const edges = 2 + next(4)
    for (let e = 0; e < edges; e++) {
      // A number per edge, so a lost label can be told from a repeated one.
      const words = FRAME_LABELS[next(FRAME_LABELS.length)]!.split('<br/>')
      const label = words[0] ? `|${words.map((w) => w + e).join('<br/>')}|` : ''
      const from = next(3) ? 'S' : all[next(all.length)]!
      const target = outer[next(outer.length)]!
      const back = next(6) === 0 && outer.includes(from)
      const to = back ? 'S' : target
      if (from !== to) lines.push(`  ${from} -->${label} ${to}`)
    }
    return `${lines.join('\n')}\n`
  })
}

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
